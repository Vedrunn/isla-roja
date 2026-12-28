// City meshes. Facades use tile textures whose alpha marks "wall" (tinted per building) vs "detail"
// (shutters, glass, iron, stone — keeps its own colour), so one texture serves every pastel building.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DISTRICTS, SIDEWALK, Grid, toWorld, COAST, LAND, WORLD, P, pointInPoly, SEAWALL_PTS, riverDist, RIVER_W } from './world.js';
import { rng, pick } from './util.js';
import { surfaceMaps, wearTexture } from './surfaces.js';
import { plantTrees, startLeaves, updateTrees } from './foliage.js';
import { wettable } from './atmosphere.js';
import { PAINT_Y, buildStreets, buildPaint, buildFills } from './roads.js';
import { buildLamps } from './lamps.js';
import { grassField, lawnMaterial } from './grass.js';
import { WALK_Y, KERB_W, paveLook, sidewalkSlab, promenadeSlab, paveBox, sidewalkMaterial, kerbMaterial } from './sidewalks.js';
import { STONE, SU, STONE_FRAG, STONE_VERT_PARS, STONE_VERT, dressedMaterial } from './stone.js';
import { Trim } from './trim.js';

const PAL = {
  vieja: ['#e8a598', '#f2c46d', '#7fc8c0', '#e9d8a6', '#c97b63', '#9fc5a8', '#f0e2c8', '#d98c8c', '#86b3c9', '#e3b16f', '#b5d1a0', '#f4b183', '#d7c3e0'],
  habana: ['#d9b89a', '#c9a27e', '#a9c4b8', '#e2c9a0', '#c48f74', '#b7b39b', '#d6a3a0', '#9fb7c9', '#e8d2b0', '#c2cfa4'],
  vedado: ['#efe8d8', '#e6dcc3', '#d9d4c8', '#c9d6d3', '#f1e4cc', '#b8c4bb', '#e8d7c1', '#f3ead9', '#f2c9b8', '#cfe3d6', '#f3e1a6', '#d8e2ee', '#ecd2dc', '#e9b99a', '#bcd6c8'],
  centro: ['#c9a27e', '#b9b29d', '#d8c3a5', '#a7a492', '#c48f74', '#d4b483', '#9fb2a5'],
  puerto: ['#8a8d88', '#7a6a5a', '#9c8f7a', '#6f7a7d', '#8f7d66'],
};
export const MAP_TINT = { vieja: '#dfa48c', habana: '#d9b48c', vedado: '#c3c9a0', centro: '#cdb08f', puerto: '#aaa397' };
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
  let awning = null; // its stripes' colour, for the awning built out over it (trim.js)
  const t = facade((C, det, S, inter) => {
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
    const awn = Math.random() < 0.5 ? '#c8102e' : '#2f6f6a'; awning = awn;
    for (let i = 0; i < 8; i++) det(i % 2 ? awn : '#efe3c6', (g) => { g.fillRect(i * 16, 22, 16, 18); g.fillRect(i * 16 + 2, 40, 12, 4); });
    det('#cfc5b0', rect(0, 114, 128, 14));
  }, 256);
  t.userData.awning = awning;
  return t;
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
/** A colonial window bay. `bare`: without the painted balconette (the building has carved ones in stone and iron: trim.js). `noShut`: the
 *  copy seen near the camera, where the shutters are 3D (trim.js): no painted ones, the window's varnished frame and glazing bars instead,
 *  and in place of the painted balconette a low rail across the opening. */
function colonial(shutter, arch, closed, bare = false, noShut = false) {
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
    if (noShut) {
      const fr = '#4a3424';
      det(fr, (g) => {
        g.fillRect(x0, y1 - 2, x1 - x0, 2); g.fillRect(x0, arch ? y0 + r : y0, 2, y1 - (arch ? y0 + r : y0)); g.fillRect(x1 - 2, arch ? y0 + r : y0, 2, y1 - (arch ? y0 + r : y0));
        if (!arch) g.fillRect(x0, y0, x1 - x0, 2);
        g.fillRect(cx - 1.2, arch ? y0 + r : y0, 2.4, y1 - (arch ? y0 + r : y0));                       // the meeting stiles of the two casements
        for (const y of arch ? [y0 + r, 70, 90] : [44, 66, 88]) g.fillRect(x0, y, x1 - x0, 1.6);         // glazing bars
        if (arch) { g.beginPath(); g.arc(cx, y0 + r, r, Math.PI, 0); g.arc(cx, y0 + r, r - 2, 0, Math.PI, true); g.fill(); g.fillRect(cx - 0.8, y0, 1.6, r); }
      });
      if (bare) { det('#2a2622', (g) => g.fillRect(x0, 106, x1 - x0, 4)); return; }
      if (!closed) det('#23201c', (g) => { g.fillRect(x0 + 2, 86, x1 - x0 - 4, 2); g.fillRect(x0 + 2, 104, x1 - x0 - 4, 1.6); for (let x = x0 + 4; x < x1 - 2; x += 4) g.fillRect(x, 86, 1.2, 19); });
      return;
    }
    if (closed) {
      det(shutter, (g) => opening(g, 2));
      det(sh, (g) => { for (let y = (arch ? y0 + r : y0) + 4; y < y1 - 2; y += 4) g.fillRect(x0 + 3, y, x1 - x0 - 6, 1.4); g.fillRect(cx - 1, y0 + 6, 2, y1 - y0 - 6); });
    } else {
      det(shutter, (g) => { g.fillRect(x0 - 16, y0 + 6, 14, y1 - y0 - 6); g.fillRect(x1 + 2, y0 + 6, 14, y1 - y0 - 6); });
      det(sh, (g) => { for (let y = y0 + 10; y < y1 - 2; y += 4) { g.fillRect(x0 - 14, y, 10, 1.3); g.fillRect(x1 + 4, y, 10, 1.3); } });
      det('#4c5a5e', (g) => { g.fillRect(cx - 1, y0 + 8, 2, y1 - y0 - 8); g.fillRect(x0 + 2, 60, x1 - x0 - 4, 2); });
    }
    if (bare) { det('#2a2622', (g) => g.fillRect(x0, 106, x1 - x0, 4)); return; }       // just the threshold of the balcony door
    det('#d8cfba', (g) => g.fillRect(x0 - 12, 108, x1 - x0 + 24, 5));                     // balcony slab
    det('#23201c', (g) => { g.fillRect(x0 - 11, 86, x1 - x0 + 22, 2.5); g.fillRect(x0 - 11, 104, x1 - x0 + 22, 2); for (let x = x0 - 10; x < x1 + 11; x += 4) g.fillRect(x, 86, 1.3, 20); });
  });
}
const TEX = {};
/** The colonial window tiles: their shutters' colour, arched or square-headed, shutters closed. */
const SHUTTER_TILES = { green: ['#557b5b', true, false], blue: ['#557790', false, false], wood: ['#6e4d34', false, true] };
/** Where a tile's window opening is (u0, v0, u1, v1 in the tile), for the curtains behind its glass. */
const WIN_COLONIAL = [38 / 128, 1 - 110 / 128, 90 / 128, 1 - 18 / 128];
function buildTextures() {
  // the colonial windows (their shutters' paint faded by the sun): with stone, each also has a copy with no painted balconette (the
  // building has carved ones), and every one a copy without its painted shutters for near the camera, where they are 3D (trim.js)
  for (const [k, [col, arch, closed]] of Object.entries(SHUTTER_TILES)) {
    TEX[k] = colonial(col, arch, closed);
    TEX[k].userData.win = WIN_COLONIAL;
    if (!STONE.ready) continue;
    TEX[k].userData.near = colonial(col, arch, closed, false, true);
    TEX[k + 'B'] = colonial(col, arch, closed, true);
    TEX[k + 'B'].userData.near = colonial(col, arch, closed, true, true);
    TEX[k + 'B'].userData.win = WIN_COLONIAL;
  }
  TEX.deco = facade((C, det) => {
    C.fillStyle = 'rgba(0,0,0,.07)'; C.fillRect(0, 0, 12, 128); C.fillRect(116, 0, 12, 128);
    C.fillStyle = 'rgba(0,0,0,.08)'; C.fillRect(0, 12, 128, 2); C.fillRect(0, 17, 128, 2);
    det('#efece4', (g) => g.fillRect(32, 28, 64, 74));
    det('#1f2629', (g) => g.fillRect(38, 34, 52, 62));
    det('#efece4', (g) => { g.fillRect(63, 34, 2, 62); g.fillRect(38, 56, 52, 2); });
    det('#ded8ca', (g) => g.fillRect(28, 102, 72, 5));
  });
  TEX.deco.userData.win = [38 / 128, 1 - 96 / 128, 90 / 128, 1 - 34 / 128];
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
  // the walls are stone (stone.js): the building's scan, tinted with its paint, takes the place of the painted plaster wherever the tile
  // is wall; windows, doors, shutters and shopfronts are the tile's own
  const stone = STONE.ready, nearMap = stone ? map.userData.near : null, win = map.userData.win;
  const { normalMap } = surfaceMaps(nearMap || map, { normal: 2.5, base: 128, soften: 1, height: facadeHeight });
  WEAR.value ??= wearTexture();
  const m = new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: 0.92 });
  m.defines = {};
  if (ground) m.defines.FACADE_GROUND = '';
  if (stone) m.defines.FACADE_STONE = '';
  if (nearMap) m.defines.FACADE_NEAR = '';
  if (win) m.defines.FACADE_WIN = `vec4( ${win.map((v) => v.toFixed(5)).join(', ')} )`;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = NIGHT; sh.uniforms.uWear = WEAR;
    if (stone) {
      Object.assign(sh.uniforms, SU);
      sh.vertexShader = STONE_VERT_PARS + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + STONE_VERT);
    }
    if (nearMap) sh.uniforms.uMapN = { value: nearMap };
    sh.fragmentShader = (stone ? STONE_FRAG : '') + 'uniform float uNight;\nuniform sampler2D uWear;\n' + (nearMap ? 'uniform sampler2D uMapN;\nuniform float uStNear;\n' : '') + sh.fragmentShader
      // the glass is found from a blurred copy of the texture (a mip level): dark, and no speckle to make the panes flicker
      .replace('#include <map_fragment>', `vec4 fTex = texture2D( map, vMapUv );
        float fLum = dot( textureLod( map, vMapUv, 2.0 ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
        #ifdef FACADE_NEAR
          // near the camera the shutters are 3D (trim.js): the tile without its painted ones, crossfaded in over the last metres as the
          // 3D ones dissolve out
          float fNear = 1.0 - smoothstep( uStNear * 0.85, uStNear, distance( vStW, cameraPosition ) );
          fTex = mix( fTex, texture2D( uMapN, vMapUv ), fNear );
          fLum = mix( fLum, dot( textureLod( uMapN, vMapUv, 2.0 ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), fNear );
        #endif
        diffuseColor.rgb *= fTex.rgb;
        #ifdef FACADE_STONE
          vec3 sAlb, sNw, sArm; int sL;
          stoneAt( vStW, normalize( vStN ), vStone.x, vStone.y, sAlb, sNw, sArm, sL );
        #endif`)
      // alpha: 1 wall (tinted), 0.5 detail, 0.16 the room behind a shop window (see facade())
      .replace('#include <color_fragment>', `float fMask = smoothstep( 0.62, 0.9, fTex.a );
        float fRoom = 1.0 - smoothstep( 0.2, 0.4, fTex.a );
        float fGlass = ( 1.0 - smoothstep( 0.022, 0.05, fLum ) ) * ( 1.0 - fRoom ) * ( 1.0 - fMask );
        #ifdef FACADE_STONE
          // the paint over the stone, faded by decades of sun to a chalky pastel: the scan's light and shade and its joints, with the tile's
          // own grime and streaks
          float fPl = dot( fTex.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
          vec3 fPaint = mix( vColor, dot( vColor, vec3( 0.2126, 0.7152, 0.0722 ) ) * vec3( 1.04, 1.0, 0.92 ), 0.3 );
          vec3 fWallC = fPaint * stoneTint( sAlb, uStMean[ sL ] ) * mix( 1.0, sArm.r, 0.45 ) * mix( 0.88, fPl, 0.5 );
        #else
          vec3 fWallC = diffuseColor.rgb * vColor;
        #endif
        diffuseColor.rgb = mix( fTex.rgb, fWallC, fMask );
        // lace curtains behind the glass of about half the windows (which ones: a hash of the tile), drawn apart by more or less
        float fCurt = 0.0;
        #if defined( FACADE_WIN ) && ! defined( FACADE_GROUND )
        {
          vec2 wl = ( fract( vMapUv ) - FACADE_WIN.xy ) / ( FACADE_WIN.zw - FACADE_WIN.xy );
          float wh = fract( sin( dot( floor( vMapUv + 0.0005 ), vec2( 41.37, 289.13 ) ) ) * 15731.743 );
          if ( wh < 0.5 ) {
            float gap = 0.06 + 0.5 * fract( wh * 13.17 ), x = abs( wl.x - 0.5 ) * 2.0;
            float cov = smoothstep( gap, gap + 0.05 + 0.25 * wl.y * fract( wh * 7.3 ), x );  // gathered back further at the foot
            // soft folds, and the lace: a fine net with a band of flowers worked along the hem, the glass behind it showing through
            vec2 lp = wl * vec2( 120.0, 270.0 ), fw = fwidth( lp );
            float fs = sin( wl.x * 85.0 + wh * 40.0 );
            float fold = mix( 0.78 + 0.22 * fs * abs( fs ), 0.8, smoothstep( 0.2, 0.8, fwidth( wl.x * 85.0 ) ) );
            float net = 0.5 + 0.5 * sin( lp.x ) * sin( lp.y ), hem = smoothstep( 0.2, 0.12, wl.y ) * ( 0.5 + 0.5 * sin( wl.x * 60.0 ) * sin( wl.y * 140.0 ) );
            float lace = mix( 0.88 + 0.12 * net - 0.25 * hem, 0.86, smoothstep( 0.5, 1.5, max( fw.x, fw.y ) ) );
            fCurt = cov * fGlass;
            diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.40, 0.38, 0.33 ) * fold * lace, fCurt * 0.88 );
          }
        }
        #endif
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
        #if defined( FACADE_GROUND ) && defined( FACADE_STONE )
          fP += ( 1.0 - smoothstep( 0.04, 0.3, fract( vMapUv.y ) ) ) * 0.16;  // rising damp: the paint gone off the foot of the wall
        #endif
        float fPeel = smoothstep( 0.86, 0.88, fP ) * fMask * fFace;
        diffuseColor.rgb *= 1.0 - smoothstep( 0.8, 0.86, fP ) * ( 1.0 - fPeel ) * 0.18 * fMask * fFace;
        #ifdef FACADE_STONE
          // the bare stone under the paint, at the light of a pale limestone whatever the scan's own (the weathered blocks are dark)
          vec3 sBare = sAlb * ( 0.32 / max( dot( uStMean[ sL ].rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.02 ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, sBare, fPeel );
        #else
          diffuseColor.rgb = mix( diffuseColor.rgb, fTex.rgb * vec3( 0.6, 0.57, 0.52 ), fPeel );
        #endif
        diffuseColor.rgb *= 1.0 - fDirt * ( 0.45 + 0.55 * fMask ) * ( 1.0 - fGlass );`)
      // plaster matt, painted wood and iron satin, glass smooth (it mirrors the sky); the shop rooms are seen through glass too
      .replace('#include <roughnessmap_fragment>', `#ifdef FACADE_STONE
          float roughnessFactor = mix( 0.6, clamp( sArm.g * 1.05, 0.45, 1.0 ), fMask );
        #else
          float roughnessFactor = mix( 0.6, roughness, fMask );
        #endif
        roughnessFactor = mix( roughnessFactor, 0.05, max( fGlass, fRoom * 0.9 ) );
        roughnessFactor = min( 1.0, roughnessFactor + fDirt * 0.15 * ( 1.0 - fGlass ) );`)
      // the stone's own relief on the wall (the tile's relief on the windows and doors), and its joints and hollows kept from the sky light
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef FACADE_STONE
          normal = normalize( mix( normal, ( viewMatrix * vec4( sNw, 0.0 ) ).xyz, fMask ) );
        #endif`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        #ifdef FACADE_STONE
          { float sAo = mix( 1.0, sArm.r, 0.8 * fMask ); reflectedLight.indirectDiffuse *= sAo; reflectedLight.indirectSpecular *= sAo; }
        #endif
        // real glass: a mirror of the sky over a dark room, strongest at a glancing look (Fresnel). Old drawn glass, each pane set a hair
        // askew in its bars and rippled, so the reflection breaks up pane by pane; below the skyline it mirrors the houses opposite, in shade
        #ifdef USE_ENVMAP
        {
          float gk = max( fGlass, fRoom * 0.6 ) * ( 1.0 - fCurt * 0.5 );
          if ( gk > 0.002 ) {
            vec2 gq = fract( vMapUv ), gp = floor( vMapUv * vec2( 4.0, 5.0 ) );
            float gh1 = fract( sin( dot( gp, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ), gh2 = fract( gh1 * 91.7 );
            vec3 gN = normalize( vNormal );
            vec3 gUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
            vec3 gB = gUp - gN * dot( gUp, gN ); gB = dot( gB, gB ) > 1e-6 ? normalize( gB ) : vec3( 0.0, 1.0, 0.0 );
            vec3 gT = cross( gB, gN );
            float gRip = sin( gq.y * 61.0 + gh1 * 6.283 ) * 0.01 + sin( gq.x * 37.0 + gh2 * 6.283 ) * 0.007;
            gN = normalize( gN + gT * ( ( gh1 - 0.5 ) * 0.045 + gRip ) + gB * ( gh2 - 0.5 ) * 0.045 );
            float gC = clamp( dot( gN, geometryViewDir ), 0.0, 1.0 );
            float gF = 0.04 + 0.96 * pow( 1.0 - gC, 5.0 );
            vec3 gRw = inverseTransformDirection( reflect( - geometryViewDir, gN ), viewMatrix );
            vec3 gRad = getIBLRadiance( geometryViewDir, gN, 0.03 );
            gRad = mix( gRad * vec3( 0.2, 0.19, 0.17 ), gRad, smoothstep( 0.0, 0.35, gRw.y ) );
            reflectedLight.indirectSpecular += gRad * min( gF * 1.2 + 0.06, 1.0 ) * gk;
          }
        }
        #endif`)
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
          // (a lamp behind a lace curtain: the lace glows, softer and paler)
          if ( uNight > 0.01 && lit < 0.34 ) totalEmissiveRadiance += fGlass * uNight * mix( mix( vec3( 1.0, 0.62, 0.28 ), vec3( 1.0, 0.86, 0.55 ), warm ) * 1.1, vec3( 1.0, 0.8, 0.55 ) * 0.75, fCurt );
        }`);
    // the street as a canyon: the lower a wall, the less of the sky it sees past the houses opposite, so the light from the sky (not the
    // sun's) falls off towards the pavement. The ground floors in shade go deeper, the upper floors stay open to the sky.
    sh.vertexShader = 'varying float vFacY;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vFacY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;');
    sh.fragmentShader = 'varying float vFacY;\n' + sh.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
      { float cyn = mix( 0.58, 1.0, smoothstep( 0.2, 13.0, vFacY ) ); reflectedLight.indirectDiffuse *= cyn; reflectedLight.indirectSpecular *= mix( 0.75, 1.0, cyn ); }`);
  };
  m.customProgramCacheKey = () => 'facade-canyon-v1';
  return m;
}

// ---------------------------------------------------------------- other textures
function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const speckle = (g, n, s, a, lo, hi, sz = 2) => { for (let i = 0; i < n; i++) { const v = (lo + Math.random() * (hi - lo)) | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; g.fillRect(Math.random() * s, Math.random() * s, sz, sz); } };
/** A cast-iron manhole cover seen from above (fills the square: a CircleGeometry maps its disc onto it): rim, rings of raised studs, rust. */
const manholeTex = () => canvasTex(256, (g, s) => {
  const c = s / 2, ring = (r, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(c, c, r, 0, 7); g.stroke(); };
  g.fillStyle = '#3a3733'; g.fillRect(0, 0, s, s);
  g.fillStyle = '#4a4640'; g.beginPath(); g.arc(c, c, c - 10, 0, 7); g.fill();
  ring(c - 6, 10, '#2a2825'); ring(c - 13, 3, '#5d5850');                                 // the frame and the cover's edge
  for (let k = 1; k <= 4; k++) ring((c - 20) * k / 4.4, 5, '#56514a');                       // raised rings
  for (let a = 0; a < 16; a++) { const t = (a / 16) * Math.PI * 2; g.strokeStyle = '#524d46'; g.lineWidth = 4; g.beginPath(); g.moveTo(c + Math.cos(t) * 18, c + Math.sin(t) * 18); g.lineTo(c + Math.cos(t) * (c - 22), c + Math.sin(t) * (c - 22)); g.stroke(); }
  for (let i = 0; i < 260; i++) { const t = Math.random() * 7, r = 20 + Math.random() * (c - 44); g.fillStyle = 'rgba(115,108,98,.75)'; g.beginPath(); g.arc(c + Math.cos(t) * r, c + Math.sin(t) * r, 2.2, 0, 7); g.fill(); } // studs
  g.fillStyle = '#2c2a27'; g.font = '700 22px Oswald, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('HABANA', c, c);
  for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(${120 + Math.random() * 40},${62 + Math.random() * 20},30,${0.12 + Math.random() * 0.16})`; g.beginPath(); g.ellipse(c + (Math.random() - 0.5) * s * 0.7, c + (Math.random() - 0.5) * s * 0.7, 6 + Math.random() * 22, 4 + Math.random() * 14, Math.random() * 3, 0, 7); g.fill(); } // rust
  speckle(g, 1800, s, 0.18, 40, 140, 1.5);
});
const pavingTex = () => canvasTex(128, (g, s) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); speckle(g, 1400, s, 0.25, 175, 255);
  g.strokeStyle = 'rgba(90,80,70,.35)'; g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, s); g.moveTo(0, i * 32); g.lineTo(s, i * 32); g.stroke(); }
  for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(80,70,60,.12)'; g.fillRect(((Math.random() * 4) | 0) * 32, ((Math.random() * 4) | 0) * 32, 32, 32); }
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
  return o.stone ? stoned(g, o.stone) : g;
}
/** Marks a geometry's stone (stone.js): o.stone = [layer, seed] on every vertex. */
function stoned(g, [layer, seed]) {
  const n = g.attributes.position.count, a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { a[i * 4] = layer; a[i * 4 + 1] = seed; }
  g.setAttribute('aStone', new THREE.BufferAttribute(a, 4));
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
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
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
  return o.stone ? stoned(g, o.stone) : g;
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
  const walk = [], kerb = [], fills = []; // sidewalks: sett paving, granite kerbs, asphalt in the corners their curves leave (sidewalks.js)
  let blockRadii = null;              // the corner radii of the block just built (for the sidewalk grid)
  const lawns = [];                   // grass.js: the lawns in the world, { cx, cz, hx, hz, a, y }
  const lawnAt = (F, x0, z0, x1, z1, y) => { const [cx, cz] = toWorld(F, (x0 + x1) / 2, (z0 + z1) / 2); lawns.push({ cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: F.a, y }); };
  const inst = { tree: [], palm: [], flam: [], royal: [], lamp: [], tank: [], crate: [], column: [], manhole: [], tlight: [],
    ao: [], cloth: [], pole: [], bench: [], rock: [] };
  const wires = [], extras = [];
  const buildings = [], labels = [], trees = [], signs = [];
  const sidewalks = new Grid(24);
  // (refine.js) what is road: a building, lamp, tree or bench must keep off it; and the footprints already built, so none is built
  // half into another (one standing wholly inside another, a tower on its podium, is meant)
  const keepOff = opts.keepOff || null, foot = new Map(), FC = 24;
  const footAt = (W) => { const xs = W.map((p) => p[0]), zs = W.map((p) => p[1]), k = []; for (let i = Math.floor(Math.min(...xs) / FC); i <= Math.floor(Math.max(...xs) / FC); i++) for (let j = Math.floor(Math.min(...zs) / FC); j <= Math.floor(Math.max(...zs) / FC); j++) k.push(i * 65536 + j); return k; };
  const pen = (A, B) => { let m = Infinity; for (const P of [A, B]) for (let i = 0; i < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length], l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l; let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity; for (const [x, z] of A) { const v = x * nx + z * nz; a0 = Math.min(a0, v); a1 = Math.max(a1, v); } for (const [x, z] of B) { const v = x * nx + z * nz; b0 = Math.min(b0, v); b1 = Math.max(b1, v); } m = Math.min(m, Math.min(a1, b1) - Math.max(a0, b0)); } return m; };
  const footClear = (W) => {
    if (keepOff) { // nothing of it on a carriageway: its corners and points along its sides
      for (let i = 0; i < W.length; i++) { const [ax, az] = W[i], [bx, bz] = W[(i + 1) % W.length], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3)); for (let k = 0; k < n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; if (keepOff.depth(x, z)[0] > 0.35) return false; } }
    }
    for (const k of footAt(W)) for (const B of foot.get(k) || []) {
      if (pen(W, B) < 0.6) continue;
      if (W.every(([x, z]) => pointInPoly(B, x, z)) || B.every(([x, z]) => pointInPoly(W, x, z))) continue;
      return false;
    }
    return true;
  };
  const footAdd = (W) => { for (const k of footAt(W)) { let l = foot.get(k); if (!l) foot.set(k, (l = [])); l.push(W); } };
  let skippedB = 0;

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

  // -------------------------------------------------- stone (stone.js, trim.js)
  // Every building is built in one of the five scans (picked from where it stands, so the city's own random sequence is untouched), keeps
  // its paint over it, and gets carved and dressed stonework, kept sparing: a moulded cornice, a string course, sills, keystones, balconettes
  // on brackets with iron railings, a plinth, shop awnings, pilasters, canopies and sun shades; and 3D louvered shutters at the windows.
  const STONED = STONE.ready;
  const trim = STONED ? new Trim() : null;
  const dressedGeo = [];          // roof slabs, parapets, balcony slabs: dressed stone, always drawn
  const pending = [];             // the buildings of the block being built, dressed once their balconies are known
  let lastDress = null;
  const IRON = [1, 1, 1];
  const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  /** A random sequence of a building's own, from where it stands in the world. */
  const own = (x, z, salt = 0) => {
    const [wx, wz] = F ? toWorld(F, x, z) : [x, z];
    let s = (Math.imul(Math.round(wx * 8) | 0, 73856093) ^ Math.imul(Math.round(wz * 8) | 0, 19349663) ^ Math.imul(salt + 1, 83492791)) >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };
  // how often each style is built in each scan: sandstone ashlar, brick, the big weathered blocks, rubble, the sea-worn tiles
  const STONE_PICK = { vieja: [3, 2, 2.5, 2.5, 0], habana: [3.5, 2.5, 2, 2, 0], centro: [3, 3.5, 2, 1.5, 0], vedado: [4, 1.5, 2, 1, 1.5], puerto: [0.5, 4.5, 3, 2, 0],
    modern: [4, 0.5, 2, 0, 2.5] }; // (the slabs and towers of the fifties: ashlar or tile cladding, no rubble)
  const pickLayer = (R, style) => {
    const w = STONE_PICK[style] || STONE_PICK.habana; let x = R() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }
    return 0;
  };
  /** The walls of a convex footprint: each from its left end seen from outside (A) along t, with outward normal n; its neighbours at
   *  either end (pa, pb), the mitre with each (tan of half the turn), and which side of the block frame it faces (key). */
  const edgesOf = (pts, facFn) => {
    const n = pts.length, [cx, cz] = centroid(pts), E = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1], len = Math.hypot(ex, ez);
      if (len < 1e-3) continue;
      let nx = ez / len, nz = -ex / len;
      if (nx * ((a[0] + b[0]) / 2 - cx) + nz * ((a[1] + b[1]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
      const t = [nz, -nx], fwd = ex * t[0] + ez * t[1] > 0;
      E.push({ A: fwd ? a : b, B: fwd ? b : a, t, n: [nx, nz], len, fac: !!facFn(a, b) });
    }
    const same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1e-3;
    for (const e of E) {
      e.pa = E.find((f) => f !== e && same(f.B, e.A)); e.pb = E.find((f) => f !== e && same(f.A, e.B));
      const k = (f) => (f ? Math.tan(Math.acos(Math.max(-1, Math.min(1, e.n[0] * f.n[0] + e.n[1] * f.n[1]))) / 2) : 0);
      e.ka = k(e.pa); e.kb = k(e.pb);
      e.key = Math.abs(e.n[1]) > 0.9 ? (e.n[1] > 0 ? 'z+' : 'z-') : Math.abs(e.n[0]) > 0.9 ? (e.n[0] > 0 ? 'x+' : 'x-') : '';
    }
    return E;
  };
  const rectPts = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  /** A wall standing out of wall E at `a` metres along it (the side panels of a railing): along E's normal, facing back along E. */
  const side = (e, a) => ({ A: [e.A[0] + e.t[0] * a, e.A[1] + e.t[1] * a], t: e.n, n: [-e.t[0], -e.t[1]] });

  /** The carved and dressed stonework of one building (see addB). */
  const dress = (d) => {
    const { o, R, h, fh, gT, color, style, up, gr, seed, classic, balc, skip, edges, gEdges, trimC } = d;
    const tc = lin(trimC), cc = lin(shade(color, 0.92)), dk = lin(shade(color, 0.62));
    const V = Math.max(1, Math.round((h - fh) / fh)), th = (h - fh) / V, upper = h > fh + 0.5;
    const facs = edges.filter((e) => e.fac);
    const kA = (e) => (e.pa && e.pa.fac ? e.ka : 0), kB = (e) => (e.pb && e.pb.fac ? e.kb : 0);
    // the cornice: the sandstone's moulded band all round under the roof slab, mitred at the corners, often on a row of brackets
    let top = h - 0.1;
    if (o.cornice !== false && up !== 'modern' && style !== 'puerto') {
      const brackets = classic && h > 7 && R() < 0.25, y1 = brackets ? h - 0.55 : h - 0.15, s = R();
      for (const e of edges) trim.add('band', e, 0, e.len, y1 - 0.62, y1, 0, 0.27, tc, 0, s, e.ka, e.kb);
      if (brackets) for (const e of facs) {
        const n = Math.max(1, Math.floor(e.len / 0.8));
        for (let i = 0; i < n; i++) { const a = ((i + 0.5) * e.len) / n; trim.add('bracket', e, a - 0.08, a + 0.08, h - 0.55, h - 0.15, 0, 0.29, tc, 0, s); }
      }
      top = y1 - 0.64;
    }
    // a string course (the band's lighter cut) along the street walls over the ground floor
    if (upper && up !== 'modern' && up !== 'warehouse' && (o.bands || (classic && R() < 0.35))) {
      const y = fh, s = R(); for (const e of facs) trim.add('course', e, 0, e.len, y - 0.12, y + 0.38, 0, 0.15, tc, 0, s, kA(e), kB(e));
    }
    const shut = SHUTTER_TILES[up] ? up : null; // the colonial windows have 3D shutters near the camera
    // quoins: dressed blocks up the corners, long and short in turn, interlocking round a free corner (not where shutters fold back)
    if (classic && upper && !shut && R() < 0.3) {
      const yb = gr.startsWith('shopArch') ? Math.max(0.3, 0.11 * gT) + 0.02 : fh, n = Math.floor((top - yb) / 0.48), dep = 0.055;
      for (const e of facs) {
        const bw = e.len / Math.max(1, Math.round(e.len / BAY)), wl = Math.min(0.62, bw * 0.16), ws = wl * 0.62;
        for (const [end, nb] of [[0, e.pa], [1, e.pb]]) {
          const free = nb && nb.fac && Math.abs(e.n[0] * nb.n[0] + e.n[1] * nb.n[1]) < 0.2;
          for (let c = 0; c < n; c++) {
            const long = free ? (c % 2 === 0) === (end === 0) : c % 2 === 0, w = long ? wl : ws, ext = free && long ? dep : 0, y0 = yb + c * 0.48 + 0.015;
            if (end === 0) trim.add('block', e, -ext, w, y0, y0 + 0.45, 0, dep, tc, 0, seed);
            else trim.add('block', e, e.len - w, e.len + ext, y0, y0 + 0.45, 0, dep, tc, 0, seed);
          }
        }
      }
    }
    // the plinth: a course of the dark blocks along the foot of the street walls
    if (style !== 'puerto' && R() < 0.5) for (const e of gEdges) if (e.fac) trim.add('block', e, e.pa && e.pa.fac ? -0.06 : 0, e.len, -0.05, Math.max(0.3, 0.11 * gT), 0, 0.06, dk, 2, seed);
    // the shutters' paint: the tile's colour, a little different on every house, and faded
    let sc = null;
    if (shut) {
      const c = new THREE.Color(SHUTTER_TILES[shut][0]).offsetHSL((R() - 0.5) * 0.05, (R() - 0.5) * 0.12, (R() - 0.5) * 0.06);
      sc = lin('#' + c.lerp(new THREE.Color('#8f8a7e'), 0.1 + R() * 0.25).getHexString());
    }
    /** The two leaves of a window from a0 to a1 along wall e, y0 to y1 high, hinged at its jambs: open by angles aL and aR (0 shut over
     *  the window, π folded back flat against the wall). A leaf swung out stands a little off the wall on its hinge pins. */
    const leaves = (e, a0, a1, y0, y1, aL, aR) => {
      const w = (a1 - a0) / 2;
      for (const [left, ang] of [[true, aL], [false, aR]]) {
        const off = ang > 1.2 ? 0.045 : 0.006, c = Math.cos(ang), s = Math.sin(ang), a = left ? a0 : a1, k = 0.93 + R() * 0.12;
        const hx = e.A[0] + e.t[0] * a + e.n[0] * off, hz = e.A[1] + e.t[1] * a + e.n[1] * off;
        const dir = left ? [e.t[0] * c + e.n[0] * s, e.t[1] * c + e.n[1] * s] : [e.t[0] * c - e.n[0] * s, e.t[1] * c - e.n[1] * s];
        const A = left ? [hx, hz] : [hx - dir[0] * w, hz - dir[1] * w];
        trim.add('shutter', { A, t: dir, n: [-dir[1], dir[0]] }, 0, w, y0, y1, 0, 0.035, [sc[0] * k, sc[1] * k, sc[2] * k], 0, R());
      }
    };
    /** How far a leaf stands open: the louvered windows (wood) mostly shut, some ajar; the others folded back, some swung half open. */
    const swing = (flat) => {
      const x = R();
      if (shut === 'wood') return x < 0.6 ? 0 : x < 0.9 ? R() * 0.45 : Math.PI - 0.06 - R() * 0.2;
      if (x < 0.07) return 0;
      if (!flat && x < 0.2) return 1.75 + R() * 0.7;
      return Math.PI - 0.05 - R() * 0.22;
    };
    // the windows of the upper floors, bay by bay (where the facade tile has them)
    if (upper && up !== 'warehouse') for (const e of facs) {
      const U = Math.max(1, Math.round(e.len / BAY)), bw = e.len / U, noBalc = skip.has(e.key);
      for (let j = 0; j < V; j++) {
        const Y = (v) => fh + j * th + v * th;
        if (up === 'modern') { // Vedado: a sun shade along every floor, fins between the bays
          trim.add('block', e, 0, e.len, Y(0.72), Y(0.72) + 0.09, 0, 0.55, cc, 0, seed);
          for (let i = 0; i <= U; i++) trim.add('block', e, Math.max(0, i * bw - 0.06), Math.min(e.len, i * bw + 0.06), Y(0.05), Y(0.72), 0, 0.42, cc, 0, seed);
          continue;
        }
        for (let i = 0; i < U; i++) {
          const A = (u) => (i + u) * bw;
          if (up === 'deco') { // a sill and a thin eyebrow over the window
            trim.add('block', e, A(0.21), A(0.79), Y(0.16), Y(0.205), 0, 0.09, tc, 0, seed);
            trim.add('block', e, A(0.23), A(0.77), Y(0.785), Y(0.81), 0, 0.2, tc, 0, seed);
            continue;
          }
          if (up === 'green') trim.add('block', e, A(0.48), A(0.52), Y(0.875), Y(0.94), 0, 0.07, tc, 0, seed); // the arch's keystone
          const balcony = balc && !noBalc;
          if (balcony) { // a balconette: a stone slab on two brackets, an iron railing round it, and the slab's shade and rust on the wall under it
            const s0 = Y(0.117), s1 = Y(0.156), a0 = A(0.255), a1 = A(0.745);
            trim.add('block', e, a0, a1, s0, s1, 0, 0.36, tc, 0, seed);
            for (const u of [0.3, 0.7]) trim.add('bracket', e, A(u) - 0.045, A(u) + 0.045, s0 - 0.3, s0, 0, 0.3, tc, 0, seed);
            trim.add('grille', e, a0 + 0.02, a1 - 0.02, s1, s1 + 0.9, 0.33, 0.335, IRON);
            for (const a of [a0 + 0.02, a1 - 0.02]) trim.add('grille', side(e, a), 0.06, 0.33, s1, s1 + 0.9, 0, 0.005, IRON);
            trim.add('stain', e, a0 - 0.06, a1 + 0.06, s0 - 0.95, s0, 0.004, 0.006, [1, 1, 1]);
          } else if (!noBalc) trim.add('block', e, A(0.27), A(0.73), Y(0.12), Y(0.145), 0, 0.1, tc, 0, seed); // a plain stone sill
          if (shut) leaves(e, A(0.297), A(0.703), Y(balcony ? 0.16 : 0.15), Y(up === 'green' ? 0.655 : 0.85), swing(balc || noBalc), swing(balc || noBalc));
        }
      }
    }
    // the ground floor: striped awnings over the shops, pilasters and keystones round the arches on some, a canopy over a lobby
    const pilasters = R() < 0.5;
    for (const e of gEdges) {
      if (!e.fac) continue;
      const U = Math.max(1, Math.round(e.len / BAY)), bw = e.len / U, arc = e.key && e.key === d.arcadeKey;
      if (gr.startsWith('shopAwning') && !arc) {
        const ac = lin(TEX[gr].userData.awning || '#c8102e');
        for (let i = 0; i < U; i++) trim.add('awning', e, i * bw + 0.15, (i + 1) * bw - 0.15, 0.577 * gT, 0.84 * gT, 0, 1.25, ac);
      } else if (gr.startsWith('shopArch') && pilasters) {
        for (let i = 0; i < U; i++) {
          const A = (u) => (i + u) * bw;
          for (const [u0, u1] of [[0.145, 0.19], [0.81, 0.855]]) {
            trim.add('block', e, A(u0), A(u1), Math.max(0.3, 0.11 * gT), 0.86 * gT, 0, 0.07, tc, 0, seed);
            trim.add('block', e, A(u0) - 0.03, A(u1) + 0.03, 0.86 * gT, 0.86 * gT + 0.12, 0, 0.1, tc, 0, seed);
          }
          trim.add('block', e, A(0.47), A(0.53), 0.865 * gT, 0.94 * gT, 0, 0.09, tc, 0, seed);
        }
      } else if (gr.startsWith('lobby') && !arc && e.len > 1) trim.add('block', e, 0.3, e.len - 0.3, 0.78 * gT, 0.78 * gT + 0.14, 0, 1.3, cc, 0, seed);
    }
  };

  /** A building: ground floor (shopfront texture) + upper floors, party walls blank, optional arcade or footprint polygon. */
  const addB = (o) => {
    let { x0, z0, x1, z1 } = o;
    const { h, color, style, poly } = o, fh = FLOOR_H[style], faces = o.faces ?? 15;
    if (poly && x0 === undefined) { x0 = Math.min(...poly.map((q) => q[0])); x1 = Math.max(...poly.map((q) => q[0])); z0 = Math.min(...poly.map((q) => q[1])); z1 = Math.max(...poly.map((q) => q[1])); }
    if (F && F.kind === 'normal') { // (refine.js) not on the road, not half into a neighbour
      const W = (poly || [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]).map(([x, z]) => toWorld(F, x, z));
      if (!footClear(W)) { skippedB++; return { fh, skipped: true }; }
      footAdd(W);
    }
    const side = shade(color, 0.86), roof = o.roof || '#9b968c';
    const up0 = o.up || pick(r, UPPER[style]), gr = shopKind(o.ground || pick(r, GROUND[style]), x0, z0);
    let gz0 = z0, gz1 = z1;
    if (o.arcade === 's') gz1 = z1 - 2.4;
    if (o.arcade === 'n') gz0 = z0 + 2.4;
    const groundTop = Math.min(h, fh), floors = Math.round(h / fh);
    // its stone, its seed (where in the scan its walls start) and its dressings: from a sequence of its own
    const R = STONED ? own(x0, z0, 7) : null;
    const layer = STONED ? o.stone ?? pickLayer(R, up0 === 'modern' ? 'modern' : style) : 0, seed = STONED ? R() : 0, st = STONED ? [layer, seed] : undefined;
    const classic = style === 'vieja' || style === 'habana' || style === 'centro' || (style === 'vedado' && up0 === 'deco');
    const balc = STONED && !o.ruin && classic && !!TEX[up0 + 'B'] && R() < 0.45; // carved balconettes (and window tiles without the painted ones)
    const up = balc ? up0 + 'B' : up0;
    const trimC = !STONED ? color : R() < 0.45 ? '#' + new THREE.Color(color).lerp(new THREE.Color('#efe8d6'), 0.6).getHexString() : shade(color, 0.94);
    const roofTop = '#' + new THREE.Color(shade(color, 0.82)).lerp(new THREE.Color('#b7795a'), 0.5).getHexString(); // the roof's tiles
    const slab = (g) => (STONED ? dressedGeo : plain).push(g);
    if (poly) {
      const facade = o.allFacade ? () => true : edgeFacade(faces, x0, z0, x1, z1);
      walls[gr].push(prism(poly, 0, groundTop, shade(color, 0.9), { uv: 'facade', fh: groundTop, facade, side, roof, ao: 0.62, stone: st }));
      if (h > fh + 0.5) walls[up].push(prism(poly, fh, h, color, { uv: 'facade', fh, facade, side, roof, stone: st }));
      if (o.cornice !== false) slab(prism(offsetPoly(poly, 0.3), h - 0.15, h + 0.35, shade(color, 0.82), STONED ? { roof: roofTop, stone: [0, seed] } : {}));
      if (o.bands && !STONED) for (let f = 1; f < floors; f++) plain.push(prism(offsetPoly(poly, 0.12), f * fh - 0.1, f * fh + 0.08, shade(color, 0.9)));
      if (o.tileRoof && o.rect) { const [cx, cz, w, d, a] = o.rect; plain.push(colorize(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2 + 0.5, 2.4, d / Math.SQRT2 + 0.5).rotateY(-a).translate(cx, h + 0.35 + 1.2, cz), o.roofColor || '#b3593b')); }
    } else {
      walls[gr].push(box(x0, gz0, x1, gz1, 0, groundTop, shade(color, 0.9), { uv: 'facade', fh: groundTop, faces, side, roof, ao: 0.62, stone: st }));
      if (h > fh + 0.5) walls[up].push(box(x0, z0, x1, z1, fh, h, color, { uv: 'facade', fh, faces, side, roof, stone: st }));
      else if (o.arcade) slab(box(x0, z0, x1, z1, groundTop - 0.4, groundTop, color, { stone: st }));
      if (o.arcade) {
        const zc = o.arcade === 's' ? z1 - 0.35 : z0 + 0.35;
        for (let x = x0 + 0.5; x <= x1 - 0.4; x += Math.max(2.8, (x1 - x0 - 1) / Math.max(1, Math.round((x1 - x0 - 1) / 3.2)))) {
          inst.column.push([x, zc, fh]); collide(x - 0.25, zc - 0.25, x + 0.25, zc + 0.25, fh, true);
        }
      }
      if (o.cornice !== false) slab(box(x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, h - 0.15, h + 0.35, shade(color, 0.82), STONED ? { roof: roofTop, stone: [0, seed] } : {}));
      if (o.bands && !STONED) for (let f = 1; f < floors; f++) plain.push(box(x0 - 0.12, z0 - 0.12, x1 + 0.12, z1 + 0.12, f * fh - 0.1, f * fh + 0.08, shade(color, 0.9)));
      if (o.tileRoof) {
        const w = x1 - x0, d = z1 - z0;
        plain.push(colorize(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2 + 0.4, 2.2, d / Math.SQRT2 + 0.4).translate((x0 + x1) / 2, h + 0.35 + 1.1, (z0 + z1) / 2), o.roofColor || '#b3593b'));
      } else if (o.parapet) {
        const p = 0.25, c = shade(color, 0.92);
        for (const [a, b, c2, d] of [[x0, z0, x1, z0 + p], [x0, z1 - p, x1, z1], [x0, z0, x0 + p, z1], [x1 - p, z0, x1, z1]]) slab(box(a, b, c2, d, h + 0.35, h + 1.1, c, STONED ? { stone: st } : {}));
        if (STONED) { // a coping of dressed stone along its top
          const k = 0.06;
          for (const [a, b, c2, d] of [[x0 - k, z0 - k, x1 + k, z0 + p + k], [x0 - k, z1 - p - k, x1 + k, z1 + k], [x0 - k, z0 + p + k, x0 + p + k, z1 - p - k], [x1 - p - k, z0 + p + k, x1 + k, z1 - p - k]])
            dressedGeo.push(box(a, b, c2, d, h + 1.1, h + 1.2, trimC, { roof: trimC, stone: [0, seed] }));
        }
      }
    }
    if (STONED && !o.ruin) {
      const edges = edgesOf(poly || rectPts(x0, z0, x1, z1), o.allFacade ? () => true : edgeFacade(faces, x0, z0, x1, z1));
      const gEdges = poly ? edges : edgesOf(rectPts(x0, gz0, x1, gz1), edgeFacade(faces, x0, gz0, x1, gz1));
      lastDress = { o, R, h, fh, gT: groundTop, color, style, up: up0, gr, seed, classic, balc, skip: new Set(), edges, gEdges, trimC,
        arcadeKey: o.arcade === 's' ? 'z+' : o.arcade === 'n' ? 'z-' : null };
      pending.push(lastDress);
    } else lastDress = null;
    if (o.aoStrip !== false) aoStrip(x0, gz0, x1, gz1, faces);
    collide(x0, gz0, x1, gz1, h + 0.4);
    buildings.push({ x0, z0, x1, z1, style, h, poly });
    return { fh };
  };
  const laundry = (x, y, z, alongX) => {
    if (r() > 0.12) return;
    for (let i = 0; i < 3 + ((r() * 2) | 0); i++) inst.cloth.push([x + (alongX ? (i - 1.5) * 0.7 : 0), y, z + (alongX ? 0 : (i - 1.5) * 0.7), alongX ? 0 : Math.PI / 2]);
  };
  /** With stone: the slab is dressed stone on brackets, the railing wrought iron round three sides (E: the wall, L: the balcony's length). */
  const stoneBalcony = (E, L, y, color) => {
    const s = lastDress ? lastDress.seed : 0, bc = lin(shade(color, 0.78));
    trim.add('grille', E, 0, L, y + 0.16, y + 1.05, 0.7, 0.705, IRON);
    for (const a of [0, L]) trim.add('grille', side(E, a), 0, 0.7, y + 0.16, y + 1.05, 0, 0.005, IRON);
    const n = Math.max(2, Math.round(L / 1.6));
    for (let i = 0; i < n; i++) { const a = 0.25 + ((L - 0.5) * i) / (n - 1); trim.add('bracket', E, a - 0.05, a + 0.05, y - 0.4, y, 0, 0.7, bc, 0, s); }
    trim.add('stain', E, -0.05, L + 0.05, y - 1.1, y, 0.004, 0.006, [1, 1, 1]); // its shade and the rust run down the wall under it
  };
  const balconies = (x0, x1, zFace, out, floors, fh, color) => {
    if (x1 - x0 < 4.5) return;
    if (STONED && lastDress) lastDress.skip.add(out > 0 ? 'z+' : 'z-');
    for (let f = 1; f < floors; f++) {
      const y = f * fh + 0.05, za = out > 0 ? zFace : zFace - 0.75, zb = out > 0 ? zFace + 0.75 : zFace;
      if (STONED) {
        dressedGeo.push(box(x0 + 0.5, za, x1 - 0.5, zb, y, y + 0.16, shade(color, 0.78), { stone: [0, lastDress ? lastDress.seed : 0] }));
        stoneBalcony(out > 0 ? { A: [x0 + 0.5, zFace], t: [1, 0], n: [0, 1] } : { A: [x1 - 0.5, zFace], t: [-1, 0], n: [0, -1] }, x1 - x0 - 1, y, color);
      } else {
        plain.push(box(x0 + 0.5, za, x1 - 0.5, zb, y, y + 0.16, shade(color, 0.78)));
        const zr = out > 0 ? zFace + 0.7 : zFace - 0.75;
        plain.push(box(x0 + 0.5, zr, x1 - 0.5, zr + 0.05, y + 0.16, y + 1.05, '#26231f'));
      }
      laundry((x0 + x1) / 2, y + 0.65, zFace + out * 0.82, true);
    }
  };
  const balconiesX = (z0, z1, xFace, out, floors, fh, color) => {
    if (z1 - z0 < 4.5) return;
    if (STONED && lastDress) lastDress.skip.add(out > 0 ? 'x+' : 'x-');
    for (let f = 1; f < floors; f++) {
      const y = f * fh + 0.05, xa = out > 0 ? xFace : xFace - 0.75, xb = out > 0 ? xFace + 0.75 : xFace;
      if (STONED) {
        dressedGeo.push(box(xa, z0 + 0.5, xb, z1 - 0.5, y, y + 0.16, shade(color, 0.78), { stone: [0, lastDress ? lastDress.seed : 0] }));
        stoneBalcony(out > 0 ? { A: [xFace, z1 - 0.5], t: [0, -1], n: [1, 0] } : { A: [xFace, z0 + 0.5], t: [0, 1], n: [-1, 0] }, z1 - z0 - 1, y, color);
      } else {
        plain.push(box(xa, z0 + 0.5, xb, z1 - 0.5, y, y + 0.16, shade(color, 0.78)));
        const xr = out > 0 ? xFace + 0.7 : xFace - 0.75;
        plain.push(box(xr, z0 + 0.5, xr + 0.05, z1 - 0.5, y + 0.16, y + 1.05, '#26231f'));
      }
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

  // which spots lie on a street (a 30 m grid of the street plan): a sidewalk corner is rounded only where it meets two streets
  const streetGrid = new Map(), SG = 30, sgKey = (cx, cz) => cx * 65536 + cz;
  for (const [a, b] of graph.edges) {
    const A = graph.nodes[a], B = graph.nodes[b], hw = graph.width(a, b) / 2, s = { ax: A.x, az: A.z, bx: B.x, bz: B.z, hw };
    for (let cx = Math.floor((Math.min(A.x, B.x) - hw - 2) / SG); cx <= Math.floor((Math.max(A.x, B.x) + hw + 2) / SG); cx++)
      for (let cz = Math.floor((Math.min(A.z, B.z) - hw - 2) / SG); cz <= Math.floor((Math.max(A.z, B.z) + hw + 2) / SG); cz++) {
        const k = sgKey(cx, cz); let l = streetGrid.get(k); if (!l) streetGrid.set(k, (l = [])); l.push(s);
      }
  }
  const onStreet = (x, z) => (streetGrid.get(sgKey(Math.floor(x / SG), Math.floor(z / SG))) || []).some((s) => {
    const ex = s.bx - s.ax, ez = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * ex + (z - s.az) * ez) / (ex * ex + ez * ez || 1)));
    return Math.hypot(s.ax + ex * t - x, s.az + ez * t - z) < s.hw + 0.2;
  });

  // -------------------------------------------------- the new city's landmarks (block kinds set in world.js), built in the block's frame
  const spinners = []; // Coney Island's big wheel turns
  const lawn = (bl, x0, z0, x1, z1) => { if (x1 - x0 < 2 || z1 - z0 < 2) return; grass.push(box(x0, z0, x1, z1, 0.15, 0.2, '#ffffff', { uv: 'tile', tile: 6 })); lawnAt(bl, x0, z0, x1, z1, 0.2); };
  const pave = (x0, z0, x1, z1, y = 0.2, color = '#d6ccb4') => paved.push(box(x0, z0, x1, z1, 0.02, y, color, { uv: 'tile' }));
  const cyl = (r0, r1, h, x, y, z, color, seg = 12) => plain.push(colorize(new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y + h / 2, z), color));
  /** A box turned by `ry` in the block's frame, with its collision (oriented, in world space). */
  const turned = (x, z, w, d, y0, y1, ry, color, hit = true) => {
    plain.push(colorize(new THREE.BoxGeometry(w, y1 - y0, d).rotateY(ry).translate(x, (y0 + y1) / 2, z), color));
    if (hit) { const [wx, wz] = toWorld(F, x, z); grid.add({ cx: wx, cz: wz, hx: w / 2, hz: d / 2, a: F.a + ry, h: y1 }); }
  };
  const landmark = (bl, R, cx, cz) => {
    const W = R.x1 - R.x0, D = R.z1 - R.z0, label = (t, x = cx, z = cz) => labels.push({ text: t, x, z, kind: 'poi' });
    switch (bl.kind) {
      case 'chinatown': { // the Barrio Chino: a red gate over the street, and the block as Centro builds it
        if (bl.rw.s >= 7) {
          const z0 = bl.z1 - 0.8, z1 = bl.z1 + bl.rw.s + 0.8, red = '#b3241e';
          for (const z of [z0, z1]) { cyl(0.45, 0.5, 6.6, cx, 0, z, red, 10); collide(cx - 0.5, z - 0.5, cx + 0.5, z + 0.5, 6.6, true); }
          plain.push(box(cx - 0.6, z0 - 1, cx + 0.6, z1 + 1, 6.6, 7.4, red));
          plain.push(colorize(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(1.8, 1.3, (z1 - z0) / Math.SQRT2 + 2.4).translate(cx, 8, (z0 + z1) / 2), '#2f6b4a'));
          plain.push(box(cx - 0.7, (z0 + z1) / 2 - 2.2, cx + 0.7, (z0 + z1) / 2 + 2.2, 5.2, 6.5, '#d9b54a'));
        }
        label(bl.name || 'BARRIO CHINO');
        return false;
      }
      case 'university': { // the Universidad on its rise: the rectorate, two wings, the great stairway and the Alma Mater
        const c = '#ece4cf', st = '#e2dccb';
        if (W < 70 || D < 70) { addB({ x0: R.x0 + 2, z0: R.z0 + 2, x1: R.x1 - 2, z1: R.z1 - 2, h: 16, color: c, style: 'vedado', up: 'deco', ground: 'shopArch', parapet: true, stone: 0 }); label('UNIVERSIDAD DE LA HABANA'); return true; }
        const b0 = R.z0 + 4, mx = cx;
        pave(R.x0, R.z0, R.x1, R.z1, 0.2, '#d9cfb6');
        addB({ x0: mx - 34, z0: b0, x1: mx + 34, z1: b0 + 20, h: 18, color: c, style: 'vedado', up: 'deco', ground: 'shopArch', parapet: true, stone: 0 });
        for (const s of [-1, 1]) addB({ x0: s < 0 ? R.x0 + 2 : R.x1 - 18, z0: b0 + 24, x1: s < 0 ? R.x0 + 18 : R.x1 - 2, z1: R.z1 - 30, h: 13, color: shade(c, 0.96), style: 'vedado', up: 'deco', ground: 'shopArch', parapet: true, stone: 0 });
        solid(mx - 30, b0 + 20, mx + 30, b0 + 27, 0, 1.5, st);                     // the terrace in front of the portico
        for (let x = mx - 14; x <= mx + 14.1; x += 4) { cyl(0.55, 0.6, 11, x, 1.5, b0 + 25, '#f3efe4', 14); collide(x - 0.5, b0 + 24.5, x + 0.5, b0 + 25.5, 12.5, true); }
        plain.push(box(mx - 16.5, b0 + 20, mx + 16.5, b0 + 26.5, 12.5, 13.8, '#efe9da'));
        for (let i = 0; i < 8; i++) plain.push(box(mx - 18, b0 + 27 + i * 1.8, mx + 18, b0 + 28.8 + i * 1.8, 0, 1.5 - i * 0.19, st)); // the stairway (walked through, not climbed)
        const sz = b0 + 46;
        solid(mx - 1.6, sz - 1.6, mx + 1.6, sz + 1.6, 0, 2.6, '#d9d2c0'); cyl(0.7, 0.95, 2.4, mx, 2.6, sz, '#6e5f45', 10); plain.push(colorize(new THREE.SphereGeometry(0.45, 10, 8).translate(mx, 5.4, sz), '#6e5f45'));
        lawn(bl, R.x0 + 22, sz + 5, mx - 4, R.z1 - 2); lawn(bl, mx + 4, sz + 5, R.x1 - 22, R.z1 - 2);
        for (let z = sz + 6; z < R.z1 - 3; z += 8) for (const x of [R.x0 + 21, R.x1 - 21]) inst.royal.push([x, z, 1]);
        label('UNIVERSIDAD DE LA HABANA');
        return true;
      }
      case 'cemetery': { // the Necrópolis de Colón: walls, the gate, avenues of tombs, the chapel in the middle
        const wall = '#e4dccb', t = 0.8, h = 3.2, gw = 10, gx = cx;
        pave(R.x0, R.z0, R.x1, R.z1, 0.18, '#cfc5ab');
        solid(R.x0, R.z0, R.x1, R.z0 + t, 0, h, wall); solid(R.x0, R.z0, R.x0 + t, R.z1, 0, h, wall); solid(R.x1 - t, R.z0, R.x1, R.z1, 0, h, wall);
        solid(R.x0, R.z1 - t, gx - gw / 2, R.z1, 0, h, wall); solid(gx + gw / 2, R.z1 - t, R.x1, R.z1, 0, h, wall);
        for (const s of [-1, 1]) solid(gx + s * (gw / 2 + 1.6) - 1.6, R.z1 - 2.4, gx + s * (gw / 2 + 1.6) + 1.6, R.z1 + 0.6, 0, 15, '#ddd5c2');
        plain.push(box(gx - gw / 2 - 3.2, R.z1 - 2.4, gx + gw / 2 + 3.2, R.z1 + 0.6, 11.5, 15, '#ddd5c2'));
        plain.push(box(gx - 3, R.z1 - 1.8, gx + 3, R.z1, 15, 18.5, '#cfc7b3'));
        pave(gx - 4, R.z0 + t, gx + 4, R.z1 - t, 0.22, '#b9b098'); pave(R.x0 + t, cz - 4, R.x1 - t, cz + 4, 0.22, '#b9b098');
        cyl(9, 9, 11, cx, 0, cz, '#ebe5d6', 8); plain.push(colorize(new THREE.SphereGeometry(8.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(cx, 11, cz), '#d3cdbf'));
        cyl(1, 1.2, 3, cx, 19, cz, '#ebe5d6', 8); collide(cx - 8.5, cz - 8.5, cx + 8.5, cz + 8.5, 12);
        const TOMB = ['#eeeae0', '#e2ddd2', '#d4cfc4', '#c9c3b6', '#f2efe8'];
        for (let x = R.x0 + 4.5; x < R.x1 - 3; x += 6) for (let z = R.z0 + 4.5; z < R.z1 - 4; z += 5) {
          if (Math.abs(x - gx) < 7 || Math.abs(z - cz) < 7 || Math.hypot(x - cx, z - cz) < 16 || r() < 0.08) continue;
          if (r() < 0.05) { // a family mausoleum
            const hh = 4 + r() * 3; solid(x - 1.8, z - 1.8, x + 1.8, z + 1.8, 0, hh, pick(r, TOMB));
            plain.push(colorize(new THREE.ConeGeometry(2.6, 1.6, 4).rotateY(Math.PI / 4).translate(x, hh + 0.8, z), '#bdb7a9'));
          } else solid(x - 1, z - 0.6, x + 1, z + 0.6, 0, 0.8 + r() * 0.9, pick(r, TOMB));
        }
        for (let z = R.z0 + 8; z < R.z1 - 6; z += 12) if (Math.abs(z - cz) > 12) for (const s of [-1, 1]) inst.tree.push([gx + s * 5.5, z, 0.8]);
        label(bl.name || 'CEMENTERIO DE COLÓN');
        return true;
      }
      case 'riviera': { // the Hotel Riviera on the Malecón: a slab tower over a podium, and the casino's dome
        const hw = Math.min(W / 2 - 1, 30), hd = Math.min(D / 2 - 1, 24);
        addB({ x0: cx - hw, z0: cz - hd, x1: cx + hw, z1: cz + hd, h: 7, color: '#e6e2d6', style: 'vedado', up: 'modern', ground: 'lobby', parapet: true });
        addB({ x0: cx - hw + 4, z0: cz - 6, x1: cx + hw * 0.45, z1: cz + 6, h: 62, color: '#eeebe2', style: 'vedado', up: 'modern', ground: 'lobby', aoStrip: false });
        plain.push(colorize(new THREE.SphereGeometry(9, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1).translate(cx + hw - 11, 7.3, cz), '#cfd9d6'));
        plain.push(box(cx - hw + 6, cz - 6.2, cx + hw * 0.45 - 2, cz - 6.1, 56, 60, '#3f6f9a'));
        label(bl.name || 'HOTEL RIVIERA');
        return true;
      }
      case 'coney': { // Coney Island: the fairground by the sea, its big wheel, the carousel and the roller coaster
        pave(R.x0, R.z0, R.x1, R.z1, 0.2, '#d9cdb0');
        const fence = '#c8102e';
        for (const [a, b, c2, d] of [[R.x0, R.z0, R.x1, R.z0 + 0.3], [R.x0, R.z0, R.x0 + 0.3, R.z1], [R.x1 - 0.3, R.z0, R.x1, R.z1], [R.x0, R.z1 - 0.3, cx - 5, R.z1], [cx + 5, R.z1 - 0.3, R.x1, R.z1]]) solid(a, b, c2, d, 0, 1.3, fence);
        for (const s of [-1, 1]) { cyl(0.25, 0.25, 6, cx + s * 5, 0, R.z1, '#efe3c6', 8); collide(cx + s * 5 - 0.3, R.z1 - 0.3, cx + s * 5 + 0.3, R.z1 + 0.3, 6, true); }
        { const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.2), new THREE.MeshStandardMaterial({ map: signTex('CONEY ISLAND', '#c8102e'), side: THREE.DoubleSide })); m.position.set(cx, 6.2, R.z1); extras.push(m); }
        // the big wheel
        const wx = R.x0 + Math.min(W * 0.3, 32), wz = cz, g = new THREE.Group(); g.position.set(wx, 0, wz); extras.push(g);
        const white = new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.6, metalness: 0.3 }), red = new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.7 });
        for (const s of [-1, 1]) for (const k of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 17, 0.5), white); leg.position.set(k * 4, 8, s * 2.2); leg.rotation.z = k * 0.27; leg.castShadow = true; g.add(leg); }
        const wheel = new THREE.Group(); wheel.position.y = 16; g.add(wheel); spinners.push(wheel);
        for (const z of [-1.2, 1.2]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(13, 0.22, 6, 48), white); ring.position.z = z; ring.castShadow = true; wheel.add(ring); }
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2, sp = new THREE.Mesh(new THREE.BoxGeometry(0.15, 13, 0.15), white); sp.position.set(Math.cos(a) * 6.5, Math.sin(a) * 6.5, 0); sp.rotation.z = a - Math.PI / 2; wheel.add(sp);
          const car = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 2), i % 2 ? red : white); car.position.set(Math.cos(a) * 13, Math.sin(a) * 13 - 1, 0); car.castShadow = true; wheel.add(car);
        }
        collide(wx - 5.5, wz - 3, wx + 5.5, wz + 3, 30);
        // the carousel
        const kx = R.x1 - Math.min(W * 0.28, 30), kz = cz - Math.min(D * 0.18, 18);
        cyl(7, 7, 0.6, kx, 0, kz, '#d9b54a', 20); cyl(0.5, 0.5, 5, kx, 0.6, kz, '#efe3c6', 8); cyl(7.4, 7.4, 0.5, kx, 4.6, kz, '#c8102e', 20);
        plain.push(colorize(new THREE.ConeGeometry(7.6, 2.6, 20).translate(kx, 6.4, kz), '#efe3c6'));
        for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; cyl(0.06, 0.06, 4, kx + Math.cos(a) * 5.5, 0.6, kz + Math.sin(a) * 5.5, '#d9b54a', 5); }
        collide(kx - 7, kz - 7, kx + 7, kz + 7, 7);
        // the roller coaster along the back fence: trestles and a track rising and dipping
        const z1 = R.z0 + 6, x0 = R.x0 + 8, x1 = R.x1 - 8, n = Math.max(6, Math.round((x1 - x0) / 6)), hAt = (i) => 4 + 5 * Math.abs(Math.sin(i * 0.55)) + (i === 2 ? 4 : 0);
        for (let i = 0; i <= n; i++) {
          const x = x0 + ((x1 - x0) * i) / n, hh = hAt(i); plain.push(box(x - 0.15, z1 - 1, x + 0.15, z1 + 1, 0, hh, '#e9e2d2')); collide(x - 0.2, z1 - 1, x + 0.2, z1 + 1, hh, true);
          if (i < n) { const xb = x0 + ((x1 - x0) * (i + 1)) / n, hb = hAt(i + 1), L = Math.hypot(xb - x, hb - hh); plain.push(colorize(new THREE.BoxGeometry(L, 0.35, 1.8).rotateZ(Math.atan2(hb - hh, xb - x)).translate((x + xb) / 2, (hh + hb) / 2 + 0.2, z1), '#c8102e')); }
        }
        for (let i = 0; i < 10; i++) inst.palm.push([R.x0 + 3 + r() * (W - 6), R.z1 - 3 - r() * 8]);
        // the midway from the gate: lawn beds either side, lamps, and the stalls (sweets, shooting, darts, rum) along it under awnings
        const m0 = cz + 8, m1 = R.z1 - 14;
        if (m1 - m0 > 10) {
          lawn(bl, R.x0 + 4, m0, cx - 9, m1); lawn(bl, cx + 9, m0, R.x1 - 4, m1);
          const awn = ['#c8102e', '#2f6f9a', '#d9b54a', '#3d7a4a'], body = ['#efe3c6', '#e8d3a8', '#f2ece0'];
          for (const s of [-1, 1]) for (let z = m0 + 3; z < m1 - 2; z += 7) {
            const x = cx + s * 7.2, a = awn[(r() * awn.length) | 0];
            solid(x - 1.3, z - 1.6, x + 1.3, z + 1.6, 0, 2.6, pick(r, body));
            plain.push(box(s < 0 ? x + 1.3 : x - 1.6, z - 1.5, s < 0 ? x + 1.6 : x - 1.3, z + 1.5, 0, 1.05, shade(a, 0.8))); // the counter
            plain.push(colorize(new THREE.BoxGeometry(1.5, 0.08, 3.4).rotateZ(s * 0.35).translate(x - s * 1.95, 2.35, z), a)); // its awning
            plain.push(colorize(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(2.1, 1.1, 2.5).translate(x, 3.15, z), a));
            if (r() < 0.5) benchAt(cx + s * 3.6, z + 3.5, s, 0, 0.2);
          }
          for (let z = m0; z < m1; z += 12) for (const s of [-1, 1]) inst.lamp.push([cx + s * 4.6, z, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0.2]);
        }
        for (let z = R.z0 + 14; z < R.z1 - 14; z += 9) for (const x of [R.x0 + 2.2, R.x1 - 2.2]) (r() < 0.4 ? inst.flam : inst.palm).push([x, z, 0.9 + r() * 0.3]); // shade along the side fences
        // the bumper cars: a pavilion open on all sides, its flat roof on posts, the little cars on its floor
        { const px = cx, pz = R.z0 + Math.min(43, D * 0.3), hw = 9, hd = 6, roofC = '#efe3c6';
          plain.push(box(px - hw, pz - hd, px + hw, pz + hd, 0.2, 0.32, '#5d5a55'));
          for (const [x, z] of [[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]]) { cyl(0.18, 0.18, 4, px + x * (hw - 0.3), 0.3, pz + z * (hd - 0.3), '#c8102e', 8); collide(px + x * (hw - 0.3) - 0.2, pz + z * (hd - 0.3) - 0.2, px + x * (hw - 0.3) + 0.2, pz + z * (hd - 0.3) + 0.2, 4, true); }
          plain.push(box(px - hw - 0.4, pz - hd - 0.4, px + hw + 0.4, pz + hd + 0.4, 4.3, 4.75, roofC), box(px - hw - 0.45, pz - hd - 0.45, px + hw + 0.45, pz + hd + 0.45, 4.05, 4.3, '#c8102e'));
          for (let i = 0; i < 7; i++) { const x = px + (r() - 0.5) * (2 * hw - 3), z = pz + (r() - 0.5) * (2 * hd - 3); turned(x, z, 1.1, 1.6, 0.32, 0.9, r() * 6, ['#c8102e', '#2f6f9a', '#d9b54a', '#3d7a4a'][i % 4], false); }
          const sg = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.5), new THREE.MeshStandardMaterial({ map: signTex('AUTOS LOCOS', '#2f6f9a'), side: THREE.DoubleSide }));
          sg.position.set(px, 5.6, pz + hd + 0.5); extras.push(sg);
        }
        label(bl.name || 'CONEY ISLAND');
        return true;
      }
      case 'revolucion': { // the Plaza de la Revolución: the great square, and the Memorial José Martí's star-shaped tower on its terraces
        pave(R.x0, R.z0, R.x1, R.z1, 0.18, '#cfc8b8');
        const stone = '#d8d2c2', mx = cx, mz = R.z0 + Math.min(42, D * 0.36);
        solid(mx - 30, mz - 26, mx + 30, mz + 26, 0, 1.6, shade(stone, 0.95)); solid(mx - 22, mz - 19, mx + 22, mz + 19, 1.6, 3.2, shade(stone, 0.97)); solid(mx - 14, mz - 12, mx + 14, mz + 12, 3.2, 4.8, stone);
        const star = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? 3.8 : 8.5; star.push([mx + Math.cos(a) * rr, mz + Math.sin(a) * rr]); }
        plain.push(prism(star, 4.8, 92, '#e1dccf'));
        plain.push(box(mx - 3.4, mz - 3.4, mx + 3.4, mz + 3.4, 92, 97, '#cfc9bb')); cyl(0.12, 0.12, 6, mx, 97, mz, '#3a3a36', 5);
        collide(mx - 7, mz - 7, mx + 7, mz + 7, 97);
        solid(mx - 3, mz + 26, mx + 3, mz + 33, 0, 4.6, '#cfc7b3'); plain.push(box(mx - 1.4, mz + 27.6, mx + 1.4, mz + 30.2, 4.6, 9, '#ece7da')); // Martí, seated, in white marble
        for (let x = R.x0 + 3; x < R.x1 - 2; x += 12) inst.royal.push([x, R.z1 - 3, 1.1]);
        for (let z = R.z0 + 4; z < R.z1 - 6; z += 12) for (const x of [R.x0 + 3, R.x1 - 3]) inst.lamp.push([x, z, 0, 0.18]);
        label(bl.name || 'PLAZA DE LA REVOLUCIÓN', cx, R.z1 - 12); label('MEMORIAL JOSÉ MARTÍ', mx, mz);
        return true;
      }
      case 'stadium': { // the Estadio Latinoamericano: tiered stands round the ball field, and its light towers
        pave(R.x0, R.z0, R.x1, R.z1, 0.2, '#c4a57a');
        const a = W / 2 - 14, b = D / 2 - 14;
        if (a < 20 || b < 20) { lawn(bl, R.x0 + 2, R.z0 + 2, R.x1 - 2, R.z1 - 2); label('ESTADIO LATINOAMERICANO'); return true; }
        lawn(bl, cx - a * 0.68, cz - b * 0.68, cx + a * 0.68, cz + b * 0.68);
        const hx = cx - a * 0.5, hz = cz + b * 0.5, s = Math.min(a, b) * 0.55; // the infield: a diamond of red earth from home plate
        plain.push(colorize(new THREE.BoxGeometry(s, 0.06, s).rotateY(Math.PI / 4).translate(hx + s * 0.5, 0.24, hz - s * 0.5), '#a8774a'));
        const n = 40;
        for (let i = 0; i < n; i++) {
          if (i % 10 === 5) continue; // the gates
          const t = ((i + 0.5) / n) * Math.PI * 2, px = Math.cos(t) * a, pz = Math.sin(t) * b, nl = Math.hypot(Math.cos(t) / a, Math.sin(t) / b), nx = Math.cos(t) / a / nl, nz = Math.sin(t) / b / nl;
          const len = (Math.hypot(a * Math.sin(t), b * Math.cos(t)) * Math.PI * 2) / n + 0.6, ry = Math.atan2(-nx, -nz); // (the box's length along the stand, its depth along the normal)
          const outfield = Math.cos(t) > 0.55 && Math.sin(t) < -0.2; // low bleachers out past centre field
          turned(cx + px + nx * 3, cz + pz + nz * 3, len, 6, 0, outfield ? 2.5 : 5, ry, '#d9d2c2');
          if (!outfield) { turned(cx + px + nx * 8.5, cz + pz + nz * 8.5, len * 1.1, 5, 0, 10, ry, '#cfc8b8'); turned(cx + px + nx * 11.5, cz + pz + nz * 11.5, len * 1.12, 1.2, 10, 13.5, ry, '#b9b2a2', false); }
        }
        for (let i = 0; i < 6; i++) {
          const t = (i / 6) * Math.PI * 2 + 0.3, x = cx + Math.cos(t) * (a + 12), z = cz + Math.sin(t) * (b + 12);
          cyl(0.45, 0.7, 34, x, 0, z, '#9a9a94', 8); plain.push(box(x - 2.6, z - 0.5, x + 2.6, z + 0.5, 34, 37.5, '#3a3a38')); collide(x - 0.7, z - 0.7, x + 0.7, z + 0.7, 34, true);
        }
        label(bl.name || 'ESTADIO LATINOAMERICANO');
        return true;
      }
      case 'station': { // the Estación Central: a long hall with two towers, the platforms and a train behind it
        const c = '#d9b48c';
        if (W < 40 || D < 24) return false;
        const fz = R.z1 - 2, bz = Math.max(R.z0 + 14, fz - 22);
        addB({ x0: R.x0 + 6, z0: bz, x1: R.x1 - 6, z1: fz, h: 13, color: c, style: 'centro', up: 'deco', ground: 'shopArch', parapet: true, bands: true, stone: 1 });
        for (const x of [R.x0 + 6, R.x1 - 14]) {
          addB({ x0: x, z0: fz - 8, x1: x + 8, z1: fz, h: 30, color: shade(c, 0.97), style: 'centro', up: 'green', ground: 'shopArch', aoStrip: false, stone: 1 });
          plain.push(colorize(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(8 / Math.SQRT2 + 0.6, 4.5, 8 / Math.SQRT2 + 0.6).translate(x + 4, 30.35 + 2.25, fz - 4), '#b3593b'));
        }
        pave(R.x0, R.z0, R.x1, bz, 0.12, '#8d877a');
        for (let k = 0; k < 3; k++) { const z = R.z0 + 3 + k * 4; plain.push(box(R.x0 + 1, z - 0.8, R.x1 - 1, z - 0.7, 0.12, 0.3, '#5a5a56')); plain.push(box(R.x0 + 1, z + 0.7, R.x1 - 1, z + 0.8, 0.12, 0.3, '#5a5a56')); }
        const pz = R.z0 + 9; plain.push(box(R.x0 + 4, pz - 1.2, R.x1 - 4, pz + 1.2, 0.12, 0.9, '#bfb6a2'));
        for (let x = R.x0 + 8; x < R.x1 - 6; x += 9) cyl(0.12, 0.12, 4, x, 0.9, pz, '#3a3d3a', 6);
        plain.push(box(R.x0 + 4, pz - 3, R.x1 - 4, pz + 3, 4.9, 5.2, '#7a2a22'));
        for (let k = 0; k < 4; k++) { const x0 = R.x0 + 10 + k * 15; if (x0 + 13 > R.x1 - 4) break; solid(x0, R.z0 + 1.6, x0 + 13, R.z0 + 4.4, 0.3, 3.8, k ? '#5a3b2a' : '#26231f'); }
        label(bl.name || 'ESTACIÓN CENTRAL');
        return true;
      }
    }
    return false;
  };

  // -------------------------------------------------- blocks
  // -------------------------------------------------- Vedado and Miramar: houses and apartment blocks standing free in their gardens
  // Every block is lawn behind a low wall with an iron railing on it, broken by a gate and its two piers at each house. Along each
  // street the block is cut into lots; on each lot a house set back behind its front garden: a mansion (a portico of columns,
  // often a pediment over it, a tiled hip roof or a parapet), an art-deco apartment block (bands, a fin rising over the entrance),
  // or one of the fifties (balconies the whole width of every floor, a penthouse under a flat roof standing out on all sides).
  const VILLA_PAL = ['#efe2c6', '#e9cba6', '#d5e0cc', '#f0dca2', '#e9c8bd', '#cbd8de', '#f3ead9', '#e6d2b0', '#dcd0bb', '#c9d9c4'];
  const APT_PAL = ['#efe9dc', '#e9e2d2', '#f2ede2', '#e3dccb', '#ece0c8', '#dde3df', '#efe2d6'];
  const FENCE = '#e8e1cf';
  /** A garden wall with an iron railing along it: along x at z (out = which way the street is: ±1), or along z at x (alongZ). */
  const railing = (a0, a1, at, out, alongZ = false) => {
    if (a1 - a0 < 0.3) return;
    const t = 0.13;
    if (alongZ) solid(at - t, a0, at + t, a1, 0, 0.6, FENCE, false); else solid(a0, at - t, a1, at + t, 0, 0.6, FENCE, false);
    if (alongZ) collide(at - t, a0, at + t, a1, 1.5); else collide(a0, at - t, a1, at + t, 1.5);
    if (STONED) {
      const E = alongZ ? (out > 0 ? { A: [at, a1], t: [0, -1], n: [1, 0] } : { A: [at, a0], t: [0, 1], n: [-1, 0] })
        : (out > 0 ? { A: [a0, at], t: [1, 0], n: [0, 1] } : { A: [a1, at], t: [-1, 0], n: [0, -1] });
      trim.add('grille', E, 0, a1 - a0, 0.6, 1.45, -0.01, -0.005, IRON);
    } else {
      const c = '#2a2723';
      if (alongZ) plain.push(box(at - 0.03, a0, at + 0.03, a1, 1.38, 1.45, c)); else plain.push(box(a0, at - 0.03, a1, at + 0.03, 1.38, 1.45, c));
    }
  };
  const pier = (x, z, h = 1.75) => { solid(x - 0.28, z - 0.28, x + 0.28, z + 0.28, 0, h, FENCE); plain.push(box(x - 0.36, z - 0.36, x + 0.36, z + 0.36, h, h + 0.14, '#ddd5c2')); };
  /** A pediment over xa..xb at height y: a triangle `rise` high, from za to zb deep (its ridge runs front to back). */
  const pediment = (xa, xb, za, zb, y, rise, color) => {
    const s = new THREE.Shape(), w = xb - xa;
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, rise); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.abs(zb - za), bevelEnabled: false });
    plain.push(colorize(g.translate((xa + xb) / 2, y, Math.min(za, zb)), color));
  };
  /** A raised panel `w` wide on the parapet of the wall at zf (out: ±1, the street's side), its top a shallow curve, a cap on it. */
  const crest = (xm, w, zf, out, y, color) => {
    const s = new THREE.Shape(), hh = 0.9 + r() * 0.7, peak = hh + Math.min(1.2, w * 0.28);
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, hh); s.quadraticCurveTo(0, 2 * peak - hh, -w / 2, hh); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.32, bevelEnabled: false, curveSegments: 6 });
    plain.push(colorize(g.translate(xm, y, out > 0 ? zf - 0.32 : zf), color));
    plain.push(box(xm - 0.18, out > 0 ? zf - 0.36 : zf - 0.04, xm + 0.18, out > 0 ? zf + 0.04 : zf + 0.36, y + peak, y + peak + 0.55, color)); // the finial
  };
  /** The portico of a mansion: columns standing `deep` out from the wall at zf (out: ±1), a beam, and a pediment or a balustrade on it. */
  const portico = (xa, xb, zf, out, colH, deep, color, pedi) => {
    const zo = zf + out * deep, n = xb - xa > 5.5 ? 4 : 2, white = '#f1ede3';
    for (let i = 0; i < n; i++) {
      const x = xa + 0.35 + ((xb - xa - 0.7) * i) / (n - 1);
      cyl(0.24, 0.28, colH - 0.3, x, 0.3, zo - out * 0.3, white, 10);
      plain.push(box(x - 0.34, zo - out * 0.3 - 0.34, x + 0.34, zo - out * 0.3 + 0.34, colH - 0.3, colH - 0.1, white)); // the capital
      collide(x - 0.28, zo - out * 0.3 - 0.28, x + 0.28, zo - out * 0.3 + 0.28, colH, true);
    }
    const z0 = Math.min(zf, zo), z1 = Math.max(zf, zo);
    plain.push(box(xa - 0.2, z0, xb + 0.2, z1, 0, 0.3, '#ddd6c6'));                       // its floor, a step up
    plain.push(box(xa + 0.6, out > 0 ? z1 : z0 - 0.9, xb - 0.6, out > 0 ? z1 + 0.9 : z0, 0, 0.15, '#d6cfbe')); // the step
    plain.push(box(xa - 0.25, z0, xb + 0.25, z1, colH - 0.1, colH + 0.55, shade(color, 0.96))); // the beam over the columns
    if (pedi) pediment(xa - 0.3, xb + 0.3, out > 0 ? zf : zo - 0.3, out > 0 ? zo + 0.3 : zf, colH + 0.55, Math.min(2.2, (xb - xa) * 0.22), shade(color, 0.93));
    else if (STONED) { // a terrace over it, behind a railing
      const E = out > 0 ? { A: [xa, zo], t: [1, 0], n: [0, 1] } : { A: [xb, zo], t: [-1, 0], n: [0, -1] };
      trim.add('grille', E, 0, xb - xa, colH + 0.55, colH + 1.4, -0.12, -0.115, IRON);
    }
  };
  const vedadoBlock = (bl, R) => {
    const W = R.x1 - R.x0, D = R.z1 - R.z0, rw = bl.rw || {}, villaShare = bl.villas ?? 0.35;
    if (W < 9 || D < 9) { for (let t = 0; t < 3; t++) inst.tree.push([R.x0 + r() * W, R.z0 + r() * D, 0.9 + r() * 0.4]); lawn(bl, R.x0, R.z0, R.x1, R.z1); return; }
    lawn(bl, R.x0, R.z0, R.x1, R.z1);
    const two = D >= 26, mid = R.z0 + D / 2;
    const rows = two ? [[R.z0, mid, -1], [mid, R.z1, 1]] : [[R.z0, R.z1, -1]];
    const gates = { '-1': [], '1': [] };
    for (const [za, zb, out] of rows) {
      const avenue = (out < 0 ? rw.n : rw.s) >= 13, depth = zb - za;
      const zStreet = out < 0 ? za : zb;
      const c = cuts(r, R.x0, R.x1, 11, 17);
      for (let i = 0; i < c.length - 1; i++) {
        const x0 = c[i], x1 = c[i + 1], first = i === 0, last = i === c.length - 2;
        const k = r(), villa = k < villaShare * (avenue ? 0.55 : 1), modern = !villa && r() < (avenue ? 0.45 : 0.18);
        const g = Math.min(villa ? 4.5 + r() * 2.5 : 3 + r() * 2, depth - 9), back = two ? 2 + r() * 2.5 : g;
        const sL = first ? 2.6 + r() * 1.5 : 1.3 + r() * 1.2, sR = last ? 2.6 + r() * 1.5 : 1.3 + r() * 1.2;
        const bx0 = x0 + sL, bx1 = x1 - sR;
        if (bx1 - bx0 < 5.5) { inst.tree.push([(x0 + x1) / 2, (za + zb) / 2, 1]); continue; }
        const bz0 = out < 0 ? za + g : za + back, bz1 = out < 0 ? zb - back : zb - g;
        if (bz1 - bz0 < 6) continue;
        const front = out < 0 ? bz0 : bz1, mx = (bx0 + bx1) / 2;
        if (villa) {
          const floors = r() < 0.15 ? 1 : r() < 0.8 ? 2 : 3, fh = FLOOR_H.habana, h = floors * fh + 0.6;
          const up = pick(r, ['green', 'blue', 'deco', 'green']), color = pick(r, VILLA_PAL);
          const tileRoof = r() < 0.4;
          addB({ x0: bx0, z0: bz0, x1: bx1, z1: bz1, h, color, style: 'habana', up, ground: TEX[up + 'B'] ? up + 'B' : up, tileRoof, parapet: !tileRoof, cornice: true, aoStrip: false,
            stone: r() < 0.75 ? 0 : 2 }); // dressed ashlar or the big weathered blocks, not brick: a mansion is rendered and painted
          const pw = Math.min(bx1 - bx0 - 1.5, 4 + r() * 3.5), grand = floors >= 2 && r() < 0.35;
          portico(mx - pw / 2, mx + pw / 2, front, out, grand ? 2 * fh : fh, 2.4, color, r() < 0.55);
          if (r() < 0.7) inst.tank.push([bx0 + 1.5, h + 0.35, out < 0 ? bz1 - 1.5 : bz0 + 1.5]);
        } else if (modern) {
          const floors = avenue ? 5 + ((r() * 6) | 0) : 4 + ((r() * 3) | 0), fh = FLOOR_H.vedado, h = floors * fh + 0.6, color = pick(r, APT_PAL);
          addB({ x0: bx0, z0: bz0, x1: bx1, z1: bz1, h, color, style: 'vedado', up: 'modern', ground: 'lobby', parapet: floors < 6, aoStrip: false });
          // a balcony the whole width of every floor on the street side: a thin slab and an iron railing
          const zf = front, zo = zf + out * 1.3, z0 = Math.min(zf, zo), z1 = Math.max(zf, zo);
          for (let f = 1; f < floors; f++) {
            const y = f * fh;
            plain.push(box(bx0 + 0.3, z0, bx1 - 0.3, z1, y - 0.06, y + 0.12, shade(color, 0.97)));
            if (STONED) trim.add('grille', out > 0 ? { A: [bx0 + 0.3, zo], t: [1, 0], n: [0, 1] } : { A: [bx1 - 0.3, zo], t: [-1, 0], n: [0, -1] }, 0, bx1 - bx0 - 0.6, y + 0.12, y + 1.05, -0.04, -0.035, IRON);
          }
          if (floors >= 6) { // the penthouse, set back, under a flat roof that stands out over it
            const k2 = 2 + r(), p0 = bx0 + k2, p1 = bx1 - k2, q0 = bz0 + k2, q1 = bz1 - k2;
            if (p1 - p0 > 3 && q1 - q0 > 3) {
              walls.modern.push(box(p0, q0, p1, q1, h + 0.35, h + 3.4, color, { uv: 'facade', fh, faces: 15, side: shade(color, 0.86), roof: '#9b968c', stone: STONED ? [0, 0.37] : undefined }));
              plain.push(box(p0 - 1, q0 - 1, p1 + 1, q1 + 1, h + 3.4, h + 3.65, shade(color, 0.95)));
            }
            const p = 0.25; // its parapet, a solid band all round
            for (const [a, b, c2, d] of [[bx0, bz0, bx1, bz0 + p], [bx0, bz1 - p, bx1, bz1], [bx0, bz0, bx0 + p, bz1], [bx1 - p, bz0, bx1, bz1]]) plain.push(box(a, b, c2, d, h + 0.35, h + 1.25, shade(color, 0.93)));
          }
        } else {
          const floors = 3 + ((r() * 3) | 0), fh = FLOOR_H.vedado, h = floors * fh + 0.6, color = pick(r, r() < 0.5 ? APT_PAL : VILLA_PAL);
          addB({ x0: bx0, z0: bz0, x1: bx1, z1: bz1, h, color, style: 'vedado', up: 'deco', ground: 'lobby', parapet: true, bands: true, aoStrip: false });
          // the entrance's fin: a pier standing out of the facade over the door and rising, stepped, over the parapet
          const fw = 0.7 + r() * 0.5, zf = front, zo = zf + out * 0.45, cc = shade(color, 0.95);
          plain.push(box(mx - fw, Math.min(zf, zo), mx + fw, Math.max(zf, zo), fh, h + 2.2, cc));
          plain.push(box(mx - fw * 0.6, Math.min(zf, zo) + (out < 0 ? 0.1 : 0), mx + fw * 0.6, Math.max(zf, zo) - (out > 0 ? 0.1 : 0), h + 2.2, h + 3.3, cc));
          if (r() < 0.6) for (let f = 1; f < floors; f++) { // speed lines: thin bands wrapping round both front corners
            const y = f * fh + fh * 0.5, za2 = out < 0 ? bz0 - 0.08 : bz1 - 1.6, zb2 = out < 0 ? bz0 + 1.6 : bz1 + 0.08;
            plain.push(box(bx0 - 0.08, za2, bx0 + 1.6, zb2, y, y + 0.14, cc), box(bx1 - 1.6, za2, bx1 + 0.08, zb2, y, y + 0.14, cc));
          }
        }
        // the path from the gate to the door, and the garden's trees
        const zg = out < 0 ? Math.min(front - 0.1, zStreet + g) : Math.max(front + 0.1, zStreet - g);
        pave(mx - 0.75, Math.min(zStreet, zg), mx + 0.75, Math.max(zStreet, zg), 0.24, '#d9d0bc');
        gates[out].push(mx);
        const fz = (zStreet + front) / 2;
        if (r() < 0.75) { const x = r() < 0.5 ? (x0 + mx - 1.5) / 2 : (mx + 1.5 + x1) / 2, q = r(); (q < 0.25 ? inst.flam : q < 0.45 ? inst.palm : inst.tree).push([x, fz, 0.75 + r() * 0.35]); }
        if (two && r() < 0.5) inst.tree.push([x0 + 1.5 + r() * (x1 - x0 - 3), out < 0 ? bz1 + back / 2 : bz0 - back / 2, 0.8 + r() * 0.4]);
      }
    }
    // the walls and railings round the block: piers at the corners and either side of every gate
    const front = (z, out, gs) => {
      let a = R.x0 + 0.3; gs.sort((p, q) => p - q);
      for (const gx of gs) { railing(a, gx - 1.05, z, out); pier(gx - 1.05, z); pier(gx + 1.05, z); a = gx + 1.05; }
      railing(a, R.x1 - 0.3, z, out);
    };
    front(R.z0 + 0.15, -1, gates['-1']);
    if (two) front(R.z1 - 0.15, 1, gates['1']); else railing(R.x0 + 0.3, R.x1 - 0.3, R.z1 - 0.15, 1);
    railing(R.z0 + 0.3, R.z1 - 0.3, R.x0 + 0.15, -1, true); railing(R.z0 + 0.3, R.z1 - 0.3, R.x1 - 0.15, 1, true);
    for (const [x, z] of [[R.x0 + 0.15, R.z0 + 0.15], [R.x1 - 0.15, R.z0 + 0.15], [R.x0 + 0.15, R.z1 - 0.15], [R.x1 - 0.15, R.z1 - 0.15]]) pier(x, z, 1.9);
  };

  /**
   * (refine.js) The bare ground a town's grid left between its blocks: a garden (a hedge round it, a gate and a path to a bench,
   * beds of vegetables, fruit trees in rows) or a grove (shade trees over a lawn, a footpath through it, benches along the path).
   */
  const fillLot = (bl, R, look) => {
    const W = R.x1 - R.x0, D = R.z1 - R.z0, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2, long = W >= D;
    if (W < 4 || D < 4) return;
    grass.push(box(R.x0, R.z0, R.x1, R.z1, 0.15, 0.2, '#ffffff', { uv: 'tile', tile: 6 })); lawnAt(bl, R.x0, R.z0, R.x1, R.z1, 0.2);
    const st = bl.streets || {}, gate = st.n ? 'n' : st.s ? 's' : st.w ? 'w' : st.e ? 'e' : long ? 'n' : 'w';
    if (bl.kind === 'garden') {
      const HEDGE = '#48683a', t = 0.7, hh = 1.05, g = 1.4; // a hedge round the garden, a gap in it for the gate
      const side = (s, a0, a1, fixed, alongX) => { const segs = s === gate ? [[a0, (a0 + a1) / 2 - g], [(a0 + a1) / 2 + g, a1]] : [[a0, a1]]; for (const [p, q] of segs) if (q - p > 0.5) (alongX ? solid(p, fixed - t / 2, q, fixed + t / 2, 0.15, hh, HEDGE) : solid(fixed - t / 2, p, fixed + t / 2, q, 0.15, hh, HEDGE)); };
      side('n', R.x0, R.x1, R.z0 + t / 2, true); side('s', R.x0, R.x1, R.z1 - t / 2, true); side('w', R.z0 + t, R.z1 - t, R.x0 + t / 2, false); side('e', R.z0 + t, R.z1 - t, R.x1 - t / 2, false);
      // the path from the gate to the middle, a bench at its end
      const gx = gate === 'w' ? R.x0 : gate === 'e' ? R.x1 : cx, gz = gate === 'n' ? R.z0 : gate === 's' ? R.z1 : cz;
      walk.push(paveBox(Math.min(gx, cx) - 0.7, Math.min(gz, cz) - 0.7, Math.max(gx, cx) + 0.7, Math.max(gz, cz) + 0.7, 0.15, 0.23, look, bl.cx, bl.cz));
      benchAt(cx + (gate === 'n' || gate === 's' ? 1.7 : 0), cz + (gate === 'w' || gate === 'e' ? 1.7 : 0), gate === 'w' ? 1 : gate === 'e' ? -1 : 0, gate === 'n' ? 1 : gate === 's' ? -1 : 0, 0.2);
      // beds of tilled earth on one side of the path, fruit trees in rows on the other
      const half = long ? [[R.x0 + 1.6, R.z0 + 1.6, cx - 1.6, R.z1 - 1.6], [cx + 1.6, R.z0 + 1.6, R.x1 - 1.6, R.z1 - 1.6]] : [[R.x0 + 1.6, R.z0 + 1.6, R.x1 - 1.6, cz - 1.6], [R.x0 + 1.6, cz + 1.6, R.x1 - 1.6, R.z1 - 1.6]];
      const [bx0, bz0, bx1, bz1] = half[0];
      if (bx1 - bx0 > 2) for (let z = bz0 + 0.8; z < bz1 - 0.6; z += 2.4) plain.push(box(bx0, z - 0.55, bx1, z + 0.55, 0.15, 0.3, r() < 0.5 ? '#6b4a33' : '#5d4330'));
      const [tx0, tz0, tx1, tz1] = half[1];
      for (let x = tx0 + 2; x < tx1 - 1; x += 5) for (let z = tz0 + 2; z < tz1 - 1; z += 5) (r() < 0.2 ? inst.palm : inst.tree).push([x + (r() - 0.5), z + (r() - 0.5), 0.55 + r() * 0.2]);
    } else {
      // the footpath along the grove's length, benches beside it, shade trees either side
      const pw = 0.9, L = long ? W : D;
      if (long) walk.push(paveBox(R.x0, cz - pw, R.x1, cz + pw, 0.15, 0.23, look, bl.cx, bl.cz)); else walk.push(paveBox(cx - pw, R.z0, cx + pw, R.z1, 0.15, 0.23, look, bl.cx, bl.cz));
      for (let s = 7; s < L - 4; s += 14) { const [x, z] = long ? [R.x0 + s, cz - pw - 0.6] : [cx - pw - 0.6, R.z0 + s]; benchAt(x, z, long ? 0 : 1, long ? 1 : 0, 0.2); }
      const n = Math.max(3, Math.round((W * D) / 55));
      for (let k = 0, tries = 0; k < n && tries < n * 6; tries++) {
        const x = R.x0 + 1.5 + r() * (W - 3), z = R.z0 + 1.5 + r() * (D - 3);
        if (long ? Math.abs(z - cz) < pw + 1.6 : Math.abs(x - cx) < pw + 1.6) continue;
        const q = r(); (q < 0.18 ? inst.flam : q < 0.32 ? inst.palm : q < 0.4 ? inst.royal : inst.tree).push([x, z, 0.8 + r() * 0.45]); k++;
      }
    }
  };
  const buildBlock = (bl) => {
    const open = bl.kind === 'plaza' || bl.kind === 'monument';
    // the sidewalk (sidewalks.js): setts in tar inside a granite kerb whose corners curve round onto the next street; every block its own
    // stone, contrast, sett size, laying angle and wear
    const look = paveLook(bl.cx, bl.cz, bl.a, open ? 'plaza' : bl.style);
    if (bl.kind === 'promenade') {
      walk.push(paveBox(bl.x0, bl.z0, bl.x1, bl.z1 - KERB_W, -0.03, WALK_Y, look, bl.cx, bl.cz));
      const s = promenadeSlab(bl.x0, bl.z0, bl.x1, bl.z1, look, bl.cx, bl.cz); kerb.push(s.kerb);
      blockRadii = null;
    } else if (bl.noWalk) { // (refine.js) a lot that faces no street: no kerb round it, the lawn meets the fields
      blockRadii = null;
    } else {
      // a corner is rounded where both its sides face a street (elsewhere it stays square, just eased)
      const rMax = Math.min(SIDEWALK - 0.15, (bl.x1 - bl.x0) * 0.45, (bl.z1 - bl.z0) * 0.45);
      const radii = [[bl.x0, bl.z0, -1, -1], [bl.x1, bl.z0, 1, -1], [bl.x1, bl.z1, 1, 1], [bl.x0, bl.z1, -1, 1]].map(([x, z, sx, sz]) =>
        (onStreet(...toWorld(bl, x + sx * 0.9, z - sz * 1.6)) && onStreet(...toWorld(bl, x - sx * 1.6, z + sz * 0.9)) ? Math.max(0.4, Math.min(look.radius, rMax)) : 0.4));
      const s = sidewalkSlab(bl.x0, bl.z0, bl.x1, bl.z1, radii, look, bl.cx, bl.cz);
      walk.push(s.walk); kerb.push(s.kerb);
      const along = bl.x1 - bl.x0 >= bl.z1 - bl.z0 ? [bl.c, -bl.s] : [bl.s, bl.c]; // the longer side's street, for the asphalt's grain
      for (const pts of s.corners) fills.push({ pts: pts.map(([x, z]) => toWorld(bl, x, z)), dir: along });
      blockRadii = radii;
    }
    // (the gutters along the kerbs are in the asphalt's shader: roads.js)
    const R ={ x0: bl.x0 + SIDEWALK, z0: bl.z0 + SIDEWALK, x1: bl.x1 - SIDEWALK, z1: bl.z1 - SIDEWALK };
    const cx = (bl.x0 + bl.x1) / 2, cz = (bl.z0 + bl.z1) / 2;

    if (bl.kind === 'garden' || bl.kind === 'grove') { fillLot(bl, bl.noWalk ? { x0: bl.x0 + 0.8, z0: bl.z0 + 0.8, x1: bl.x1 - 0.8, z1: bl.z1 - 0.8 } : R, look); return; }
    if (bl.kind === 'promenade') {
      for (let x = bl.x0 + 11; x < bl.x1; x += 22) inst.lamp.push([x, bl.z1 - 0.7, 0, WALK_Y]);
      for (let x = bl.x0 + 4; x < bl.x1 - 2; x += 22) benchAt(x, bl.z0 + 1.1, 0, -1);
      return;
    }
    if (bl.kind === 'park') {
      grass.push(box(R.x0 - 1, R.z0 - 1, R.x1 + 1, R.z1 + 1, 0.15, 0.2, '#ffffff', { uv: 'tile', tile: 6 }));
      // the lawn's four quarters between the paths (grass.js grows blades on them)
      for (const [a, b, c2, d] of [[R.x0 - 1, R.z0 - 1, cx - 1.2, cz - 1.2], [cx + 1.2, R.z0 - 1, R.x1 + 1, cz - 1.2], [R.x0 - 1, cz + 1.2, cx - 1.2, R.z1 + 1], [cx + 1.2, cz + 1.2, R.x1 + 1, R.z1 + 1]]) lawnAt(bl, a, b, c2, d, 0.2);
      walk.push(paveBox(cx - 1.2, R.z0 - 1, cx + 1.2, R.z1 + 1, 0.15, 0.22, look, bl.cx, bl.cz)); // paths of setts across the park
      walk.push(paveBox(R.x0 - 1, cz - 1.2, R.x1 + 1, cz + 1.2, 0.15, 0.22, look, bl.cx, bl.cz));
      solid(cx - 1.4, cz - 1.4, cx + 1.4, cz + 1.4, 0, 1.8, '#d8d0bd'); solid(cx - 0.4, cz - 0.4, cx + 0.4, cz + 0.4, 1.8, 3.6, '#6f6a5e');
      const armas = bl.name === 'PLAZA DE ARMAS';
      if (armas) for (let t = 0; t <= 1; t += 0.25) for (const [x, z] of [[R.x0 + (R.x1 - R.x0) * t, R.z0 - 0.5], [R.x0 + (R.x1 - R.x0) * t, R.z1 + 0.5], [R.x0 - 0.5, R.z0 + (R.z1 - R.z0) * t], [R.x1 + 0.5, R.z0 + (R.z1 - R.z0) * t]]) if (t > 0 && t < 1 || x === R.x0 - 0.5) inst.royal.push([x, z, 0.9]);
      for (let t = 0; t < 12; t++) {
        const x = R.x0 + r() * (R.x1 - R.x0), z = R.z0 + r() * (R.z1 - R.z0);
        if (Math.abs(x - cx) < 2.5 || Math.abs(z - cz) < 2.5) continue;
        const k = r();
        (armas ? inst.royal : bl.style === 'vieja' ? (k < 0.5 ? inst.palm : inst.tree) : k < 0.3 ? inst.flam : k < 0.45 ? inst.royal : inst.tree).push([x, z, 0.9 + r() * 0.4]);
      }
      benchAt(cx + 5, cz - 1.9, 0, 1, 0.2); benchAt(cx - 5, cz + 1.9, 0, -1, 0.2); benchAt(cx - 1.9, cz - 5, 1, 0, 0.2); benchAt(cx + 1.9, cz + 5, -1, 0, 0.2);
      if (bl.name) labels.push({ text: bl.name, x: cx, z: cz, kind: 'poi' });
      return;
    }
    if (bl.kind === 'hospital' || bl.kind === 'gunshop') return; // built by hospital.js and places.js
    if (landmark(bl, R, cx, cz)) return;                         // the new city's big places (see landmark below)
    if (bl.kind === 'plaza') {
      if (bl.style === 'vieja') {
        plain.push(colorize(new THREE.CylinderGeometry(3, 3.2, 0.8, 16).translate(cx, 0.4, cz), '#d9cfb8'));
        plain.push(colorize(new THREE.CylinderGeometry(0.5, 0.7, 2.8, 8).translate(cx, 1.4, cz), '#cfc3a8'));
        collide(cx - 3, cz - 3, cx + 3, cz + 3, 0.9);
        for (const [x, z] of [[R.x0 + 1, R.z0 + 1], [R.x1 - 1, R.z0 + 1], [R.x0 + 1, R.z1 - 1], [R.x1 - 1, R.z1 - 1]]) inst.palm.push([x, z]);
        labels.push({ text: bl.name || 'PLAZA', x: cx, z: cz, kind: 'poi' });
      } else {
        for (let i = 0; i < 4; i++) inst.palm.push([R.x0 + 2 + r() * (R.x1 - R.x0 - 4), R.z0 + 2 + r() * (R.z1 - R.z0 - 4)]);
        if (bl.name) labels.push({ text: bl.name, x: cx, z: cz, kind: 'poi' });
      }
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
      labels.push({ text: bl.name || 'HOTEL', x: cx, z: cz, kind: 'poi' });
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
      addB({ x0: R.x0, z0: R.z0 + 2, x1: R.x1, z1: R.z1 - 2, h: 13, color: '#e6dfcd', style: 'centro', up: 'deco', ground: 'shopArch', cornice: true, stone: 0 });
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
      addB({ x0: R.x0 + 2, z0: R.z0, x1: R.x1 - 2, z1: R.z1 - 4, h: 16, color: stone, style: 'vieja', up: 'wood', ground: 'shopArch', stone: 2 });
      addB({ x0: R.x0, z0: R.z1 - 5, x1: R.x0 + 4.5, z1: R.z1, h: 26, color: stone, style: 'vieja', up: 'green', ground: 'shopArch', stone: 2 });
      addB({ x0: R.x1 - 4.5, z0: R.z1 - 5, x1: R.x1, z1: R.z1, h: 26, color: stone, style: 'vieja', up: 'green', ground: 'shopArch', stone: 2 });
      plain.push(box(R.x0 + 4.5, R.z1 - 1, R.x1 - 4.5, R.z1, 16, 20, shade(stone, 0.95)));
      for (const x of [R.x0 + 2.25, R.x1 - 2.25]) plain.push(colorize(new THREE.ConeGeometry(2.6, 5, 4).rotateY(Math.PI / 4).translate(x, 29, R.z1 - 2.5), shade(stone, 0.85)));
      labels.push({ text: bl.name || 'CATEDRAL', x: cx, z: cz, kind: 'poi' });
      return;
    }

    if (bl.kind === 'nacional') {
      grass.push(box(R.x0, R.z0, R.x1, R.z1, 0.15, 0.2, '#ffffff', { uv: 'tile', tile: 6 }));
      lawnAt(bl, R.x0, R.z0, R.x1, R.z1, 0.2); // (the hotel's own footprint is kept clear by its collision boxes)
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
      addB({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h, color: c, style: 'habana', up: 'green', ground: 'shopArch', bands: true, parapet: true, stone: 0 });
      for (const [x, z] of [[R.x0, R.z0], [R.x1, R.z0], [R.x0, R.z1], [R.x1, R.z1]]) {
        plain.push(colorize(new THREE.CylinderGeometry(1.7, 1.7, 6, 14).translate(x, h + 3, z), c));
        plain.push(colorize(new THREE.SphereGeometry(1.9, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, h + 6, z), '#cfc8b6'));
        plain.push(colorize(new THREE.ConeGeometry(0.25, 2.2, 8).translate(x, h + 8.4, z), '#3a3a36'));
      }
      labels.push({ text: bl.name || 'GRAN TEATRO', x: cx, z: cz, kind: 'poi' });
      return;
    }
    if (bl.kind === 'telegrafo') {
      // Hotel Telégrafo on the Parque Central: four floors of blue walls framed in white, an arcade of white columns along the
      // street, white pilasters between the bays, string courses at every floor and a red roof behind the white parapet
      const blue = '#2f6eb8', white = '#f3efe6', fh = FLOOR_H.habana, h = 4 * fh + 0.6;
      addB({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h, color: blue, style: 'habana', up: 'blue', ground: 'shopArch', arcade: 's', bands: true, cornice: true, parapet: true, roof: '#b8322a', stone: 0 });
      const k = 0.22;
      for (let f = 1; f <= 4; f++) plain.push(box(R.x0 - k, R.z0 - k, R.x1 + k, R.z1 + k, f * fh - 0.18, f * fh + 0.12, white)); // string courses
      for (let x = R.x0; x <= R.x1 + 0.01; x += (R.x1 - R.x0) / Math.max(1, Math.round((R.x1 - R.x0) / 4.4))) {
        plain.push(box(x - 0.28, R.z0 - k, x + 0.28, R.z0 + 0.05, fh, h, white), box(x - 0.28, R.z1 - 0.05, x + 0.28, R.z1 + k, fh, h, white));
      }
      for (let z = R.z0; z <= R.z1 + 0.01; z += (R.z1 - R.z0) / Math.max(1, Math.round((R.z1 - R.z0) / 4.4))) {
        plain.push(box(R.x0 - k, z - 0.28, R.x0 + 0.05, z + 0.28, fh, h, white), box(R.x1 - 0.05, z - 0.28, R.x1 + k, z + 0.28, fh, h, white));
      }
      plain.push(box(R.x0 + 0.4, R.z0 + 0.4, R.x1 - 0.4, R.z1 - 0.4, h + 0.36, h + 0.5, '#b8322a')); // the red roof
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.4), new THREE.MeshStandardMaterial({ map: signTex('HOTEL TELÉGRAFO', '#f3efe6', '#2a4f86', 1024, 110), roughness: 0.6 }));
      sg.position.set(cx, h - 1.2, R.z1 + 0.32); extras.push(sg);
      labels.push({ text: 'HOTEL TELÉGRAFO', x: cx, z: cz, kind: 'poi' });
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
      addB({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h: 17, color: c, style: 'centro', up: 'deco', ground: 'lobby', bands: true, stone: 1 });
      addB({ x0: R.x0 + 2.5, z0: R.z0 + 2.5, x1: R.x1 - 2.5, z1: R.z1 - 2.5, h: 29, color: shade(c, 0.96), style: 'centro', up: 'deco', ground: 'lobby', aoStrip: false, stone: 1 });
      addB({ x0: R.x0 + 4.5, z0: R.z0 + 4.5, x1: R.x1 - 4.5, z1: R.z1 - 4.5, h: 37, color: '#c98f62', style: 'centro', up: 'deco', ground: 'lobby', aoStrip: false, stone: 1 });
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
        // houses are not glued to each other: between most neighbours a passage or a narrow side yard (the corners stay closed)
        const gap = () => (r() < 0.65 ? 0.45 + r() * 1.1 : 0);
        if (face === 'n' || face === 's') { if (!(faces & 2) && x1 - x0 > 5) x0 += gap(); if (!(faces & 1) && x1 - x0 > 5) x1 -= gap(); }
        else { if (z1 - z0 > 5) z0 += gap(); if (z1 - z0 > 5) z1 -= gap(); }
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
        let poly = chamf && anyCorner && !arcade && x1 - x0 > 5 && z1 - z0 > 5 ? chamfer(x0, z0, x1, z1, corner) : null;
        // a lot between its neighbours: the front stays on the street, the back wall runs askew at its own depth (nothing square)
        if (!poly && !anyCorner && x1 - x0 > 4 && z1 - z0 > 4 && r() < 0.7) {
          const k0 = -1.2 + r() * 3.2, k1 = -1.2 + r() * 3.2;
          if (face === 'n') poly = [[x0, z0], [x1, z0], [x1, Math.max(z0 + 3, z1 + k1)], [x0, Math.max(z0 + 3, z1 + k0)]];
          else if (face === 's') poly = [[x0, Math.min(z1 - 3, z0 - k0)], [x1, Math.min(z1 - 3, z0 - k1)], [x1, z1], [x0, z1]];
          else if (face === 'w') poly = [[x0, z0], [Math.max(x0 + 3, x1 + k0), z0], [Math.max(x0 + 3, x1 + k1), z1], [x0, z1]];
          else poly = [[Math.min(x1 - 3, x0 - k0), z0], [x1, z0], [x1, z1], [Math.min(x1 - 3, x0 - k1), z1]];
        }
        const tileRoof = !ruin && !poly && floors <= 2 && r() < (bl.low ? 0.92 : 0.35);
        const parapet = !ruin && !tileRoof && r() < 0.6;
        addB({ x0, z0, x1, z1, h, color, style: st, faces, arcade, tileRoof, poly, parapet, cornice: !ruin, bands: !ruin && floors >= 2, ruin });
        // the eclectic skyline of Centro: a raised panel with a curved top over the middle of the parapet (where the builder put the
        // year or his name), and on some corners a mirador, a little round lookout tower under a dome
        if (parapet && !poly && st !== 'vieja' && floors >= 2 && x1 - x0 >= 5.5 && (face === 'n' || face === 's') && r() < 0.4) crest((x0 + x1) / 2, Math.min(x1 - x0 - 1.5, 3 + r() * 2.5), face === 's' ? z1 : z0, face === 's' ? 1 : -1, h + 0.35, shade(color, 0.95));
        if (poly && !ruin && floors >= 3 && r() < 0.3) {
          const k = 2.4, [px, pz] = corner.nw ? [x0 + k, z0 + k] : corner.ne ? [x1 - k, z0 + k] : corner.sw ? [x0 + k, z1 - k] : [x1 - k, z1 - k];
          cyl(1.45, 1.45, 3.4, px, h + 0.35, pz, shade(color, 0.97), 8);
          cyl(1.47, 1.47, 1.5, px, h + 1.3, pz, '#2c3133', 8);                                                   // its windows all round
          cyl(1.62, 1.62, 0.25, px, h + 3.75, pz, shade(color, 0.85), 8);
          plain.push(colorize(new THREE.SphereGeometry(1.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(px, h + 4, pz), r() < 0.5 ? '#c27a55' : '#d8d2c2'));
          cyl(0.06, 0.1, 1.1, px, h + 5.4, pz, '#3a3a36', 6);
        }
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
          // a top floor set back from the street (a later addition, a penthouse): the skyline steps
          if (floors >= 3 && !bl.low && r() < 0.22 && x1 - x0 > 6 && z1 - z0 > 6) {
            const k = 1.6, sx0 = x0 + (faces & 2 ? k : 0), sx1 = x1 - (faces & 1 ? k : 0), sz0 = z0 + (faces & 8 ? k : 0), sz1 = z1 - (faces & 4 ? k : 0), uk = pick(r, UPPER[st]);
            walls[uk].push(box(sx0, sz0, sx1, sz1, h + 0.35, h + 0.35 + fh, shade(color, 0.97), { uv: 'facade', fh, faces: 15, side: shade(color, 0.85), roof: '#9b968c', stone: STONED ? [0, r()] : undefined }));
            plain.push(box(sx0 - 0.2, sz0 - 0.2, sx1 + 0.2, sz1 + 0.2, h + 0.2 + fh, h + 0.55 + fh, shade(color, 0.82)));
          }
        }
        const bx = poly ? poly.map((q) => q[0]) : [x0, x1], bz = poly ? poly.map((q) => q[1]) : [z0, z1];
        const L = { x0: Math.min(...bx), z0: Math.min(...bz), x1: Math.max(...bx), z1: Math.max(...bz), face, floors, h, color, ruin }; occ.push(L); return L;
      };
      const occ = [];
      /** A back wing: a lower (or as tall) building behind a lot, reaching into the patio; kept clear of every other footprint. */
      const wing = (L, room) => {
        if (L.ruin || r() > (bl.low ? 0.45 : 0.75)) return;
        const along = L.face === 'n' || L.face === 's', span = along ? L.x1 - L.x0 : L.z1 - L.z0; if (span < 4) return;
        const ww = Math.max(3, span * (0.35 + r() * 0.55)), off = r() * (span - ww), deep = 2.5 + r() * Math.max(5.5, (D + W) * 0.08);
        const a = along ? L.x0 + off : L.z0 + off, b = a + ww;
        const w = L.face === 'n' ? { x0: a, x1: b, z0: L.z1, z1: L.z1 + deep } : L.face === 's' ? { x0: a, x1: b, z0: L.z0 - deep, z1: L.z0 }
          : L.face === 'w' ? { x0: L.x1, x1: L.x1 + deep, z0: a, z1: b } : { x0: L.x0 - deep, x1: L.x0, z0: a, z1: b };
        if (w.x0 < room.x0 || w.x1 > room.x1 || w.z0 < room.z0 || w.z1 > room.z1) return;
        if (occ.some((o) => o !== L && w.x0 < o.x1 + 0.7 && w.x1 > o.x0 - 0.7 && w.z0 < o.z1 + 0.7 && w.z1 > o.z0 - 0.7)) return;
        occ.push(w);
        const fl = Math.max(1, L.floors - ((r() * 3) | 0)), h2 = fl * fh + 0.6 + (fl === L.floors ? -0.45 : 0);
        addB({ ...w, h: h2, color: shade(L.color, 0.93 + r() * 0.1), style: st, faces: 15, ground: pick(r, UPPER[st]), tileRoof: fl <= 2 && r() < (bl.low ? 0.8 : 0.4), parapet: r() < 0.5, cornice: r() < 0.6, aoStrip: false });
        if (r() < 0.3) inst.tank.push([(w.x0 + w.x1) / 2, h2 + 0.35, (w.z0 + w.z1) / 2]);
      };
      /** Sheds, workshops and little houses in what is left of the patio. */
      const infill = (room, n) => {
        for (let t = 0, made = 0; t < n * 6 && made < n; t++) {
          const big = room.x1 - room.x0 > 24 && room.z1 - room.z0 > 20 && r() < 0.5, w = big ? 7 + r() * 8 : 3 + r() * 6, d = big ? 6 + r() * 7 : 3 + r() * 5, x0 = room.x0 + r() * Math.max(0, room.x1 - room.x0 - w), z0 = room.z0 + r() * Math.max(0, room.z1 - room.z0 - d);
          const b = { x0, z0, x1: Math.min(room.x1, x0 + w), z1: Math.min(room.z1, z0 + d) };
          if (b.x1 - b.x0 < 2.6 || b.z1 - b.z0 < 2.6 || occ.some((o) => b.x0 < o.x1 + 1.1 && b.x1 > o.x0 - 1.1 && b.z0 < o.z1 + 1.1 && b.z1 > o.z0 - 1.1)) continue;
          occ.push(b); made++;
          const fl = big ? 2 + ((r() * (bl.low ? 1 : 3)) | 0) : 1 + (r() < 0.35 ? 1 : 0), col = pick(r, PAL[st]);
          addB({ ...b, h: fl * fh + 0.4, color: shade(col, 0.92), style: st, faces: 15, ground: pick(r, UPPER[st]), tileRoof: r() < 0.55, parapet: r() < 0.4, cornice: false, aoStrip: false });
        }
      };
      if (W >= 13 && D >= 13) {
        // perimeter block around an inner patio
        const base = clamp(Math.min(W, D) * 0.2, 4.8, bl.low ? 9 : 12.5); // a big block has deep houses
        let dN = base * (0.88 + r() * 0.3), dS = base * (0.88 + r() * 0.3), dW = base * (0.8 + r() * 0.25), dE = base * (0.8 + r() * 0.25);
        if (D - dN - dS < 2.5) dN = dS = (D - 2.5) / 2;
        if (W - dW - dE < 2.5) dW = dE = (W - 2.5) / 2;
        // every lot its own depth: the middle ones reach further into the patio or stop short, so the back of the block is ragged
        const patio = () => D - dN - dS;
        const lots = [];
        for (const [za, zb, north] of [[R.z0, R.z0 + dN, true], [R.z1 - dS, R.z1, false]]) {
          const c = cuts(r, R.x0, R.x1, mn, mx);
          for (let i = 0; i < c.length - 1; i++) {
            const first = i === 0, last = i === c.length - 2, mid = c[i] >= R.x0 + dW + 0.3 && c[i + 1] <= R.x1 - dE - 0.3;
            let a = za, b = zb;
            if (mid && r() < 0.6) { const ex = Math.min(r() < 0.6 ? r() * 3.5 : -r() * 1.6, (patio() - 3) / 2); if (north) b += ex; else a -= ex; }
            lots.push(lot(c[i], a, c[i + 1], b, (last ? 1 : 0) | (first ? 2 : 0) | (north ? 8 : 4), { nw: north && first, ne: north && last, sw: !north && first, se: !north && last }, north ? 'n' : 's'));
          }
        }
        for (const [xa, xb, west] of [[R.x0, R.x0 + dW, true], [R.x1 - dE, R.x1, false]]) {
          const c = cuts(r, R.z0 + dN, R.z1 - dS, mn, mx);
          for (let i = 0; i < c.length - 1; i++) {
            let a = xa, b = xb;
            if (r() < 0.5) { const ex = Math.min(r() < 0.6 ? r() * 3 : -r() * 1.2, (W - dW - dE - 3) / 2); if (west) b += ex; else a -= ex; }
            // a deeper side lot must not run into the lots along the other streets
            const L0 = { x0: a, x1: b, z0: c[i], z1: c[i + 1] };
            if (occ.some((o) => L0.x0 < o.x1 - 0.05 && L0.x1 > o.x0 + 0.05 && L0.z0 < o.z1 - 0.05 && L0.z1 > o.z0 + 0.05)) { a = xa; b = xb; }
            lots.push(lot(a, c[i], b, c[i + 1], west ? 2 : 1, {}, west ? 'w' : 'e'));
          }
        }
        const room = { x0: R.x0 + 2, x1: R.x1 - 2, z0: R.z0 + 2, z1: R.z1 - 2 };
        for (const L of lots) wing(L, room);
        if (W > 22 && D > 20) { const pa = (W - dW - dE) * (D - dN - dS); infill({ x0: R.x0 + dW, x1: R.x1 - dE, z0: R.z0 + dN, z1: R.z1 - dS }, Math.min(16, Math.max(1, Math.round(pa / (bl.low ? 150 : 85))))); }
        if (r() < 0.4) { const tx = (R.x0 + dW + R.x1 - dE) / 2, tz = (R.z0 + dN + R.z1 - dS) / 2; if (!occ.some((o) => tx > o.x0 - 2 && tx < o.x1 + 2 && tz > o.z0 - 2 && tz < o.z1 + 2)) inst.tree.push([tx, tz, 0.7]); }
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
      vedadoBlock(bl, R);
    } else if (bl.style === 'puerto') {
      // the docks: a row of sheds of their own lengths and heights under gable roofs, an office or a tank farm in their place now and
      // then, and the yard between them stacked with crates
      const BX0 = bl.x0 + 3, BX1 = bl.x1 - 3, BZ0 = bl.z0 + 3, BZ1 = bl.z1 - 3, along = BX1 - BX0 >= BZ1 - BZ0, cross = along ? BZ1 - BZ0 : BX1 - BX0;
      const strips = cross > 48 ? [[0, cross / 2 - 4], [cross / 2 + 4, cross]] : [[0, cross]]; // a deep block: two rows of sheds, a lane between
      for (const [s0, s1] of strips) {
      const X0 = along ? BX0 : BX0 + s0, X1 = along ? BX1 : BX0 + s1, Z0 = along ? BZ0 + s0 : BZ0, Z1 = along ? BZ0 + s1 : BZ1;
      const c = cuts(r, along ? X0 : Z0, along ? X1 : Z1, 13, 28);
      for (let i = 0; i < c.length - 1; i++) {
        const gap = r() < 0.5 ? 0 : 1.5 + r() * 3, a = c[i] + (i ? gap / 2 : 0), b = c[i + 1] - (i < c.length - 2 ? gap / 2 : 0);
        const yard = r() < 0.4 ? 6 + r() * 10 : 0, inset = r() * 2.5, k = r();
        const q = along ? { x0: a, x1: b, z0: Z0 + inset, z1: Z1 - yard } : { x0: X0 + inset, x1: X1 - yard, z0: a, z1: b };
        if (q.x1 - q.x0 < 6 || q.z1 - q.z0 < 6) continue;
        const col = pick(r, PAL.puerto);
        if (k < 0.18) { // an office: two or three floors, flat roof
          addB({ ...q, h: (2 + ((r() * 2) | 0)) * FLOOR_H.centro + 0.6, color: pick(r, PAL.centro), style: 'centro', faces: 15, parapet: true });
        } else if (k < 0.28) { // a tank farm: fuel or molasses tanks behind a low wall
          const n = 1 + ((r() * 3) | 0), cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, rad = Math.min(q.x1 - q.x0, q.z1 - q.z0) / (n > 1 ? 4.4 : 2.4);
          for (let t = 0; t < n; t++) { const tx = n > 1 ? cx + (t - (n - 1) / 2) * rad * 2.2 * (along ? 0 : 1) : cx, tz = n > 1 ? cz + (t - (n - 1) / 2) * rad * 2.2 * (along ? 1 : 0) : cz, th = 8 + r() * 6;
            plain.push(colorize(new THREE.CylinderGeometry(rad, rad, th, 18).translate(tx, th / 2, tz), t % 2 ? '#d9d4c8' : '#bdb6a6')); collide(tx - rad, tz - rad, tx + rad, tz + rad, th); }
        } else {
          const h = 7 + r() * 6;
          addB({ ...q, h, color: col, style: 'puerto', cornice: false });
          const lx = q.x1 - q.x0, lz = q.z1 - q.z0, ridgeX = lx >= lz, len = ridgeX ? lx : lz, span = ridgeX ? lz : lx; // the gable runs the long way
          const roof = new THREE.CylinderGeometry(1, 1, len, 3, 1).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 1.4 + r() * 0.6, span / 2 / 0.866);
          if (!ridgeX) roof.rotateY(Math.PI / 2);
          plain.push(colorize(roof.translate((q.x0 + q.x1) / 2, h + 0.7, (q.z0 + q.z1) / 2), shade(col, 0.75)));
        }
        if (yard) {
          const Y = along ? { x0: q.x0, x1: q.x1, z0: q.z1, z1: Z1 } : { x0: q.x1, x1: X1, z0: q.z0, z1: q.z1 };
          for (let n = 0; n < 2 + ((r() * 4) | 0); n++) {
            const px = Y.x0 + 1.5 + r() * Math.max(0, Y.x1 - Y.x0 - 3), pz = Y.z0 + 1.5 + r() * Math.max(0, Y.z1 - Y.z0 - 3), hh = 1 + ((r() * 3) | 0);
            inst.crate.push([px, pz, hh]); collide(px - 1, pz - 1, px + 1, pz + 1, hh * 1.2);
          }
        }
      }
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
    const snap = { walk: walk.length, kerb: kerb.length, plain: plain.length, paved: paved.length, grass: grass.length, walls: lens(walls), inst: lens(inst), buildings: buildings.length, labels: labels.length, signs: signs.length, extras: extras.length, scene: scene.children.length, dressed: dressedGeo.length };
    const trimMark = trim?.mark();
    buildBlock({ ...b, x0: -b.hw, x1: b.hw, z0: -b.hd, z1: b.hd });
    for (const d of pending) dress(d); // its buildings' stonework, now that their balconies are known
    pending.length = 0; lastDress = null;
    MATRIX.makeRotationY(b.a).setPosition(b.cx, 0, b.cz);
    for (const g of plain.slice(snap.plain)) g.applyMatrix4(MATRIX);
    for (const g of dressedGeo.slice(snap.dressed)) g.applyMatrix4(MATRIX);
    if (trim) trim.place(trimMark, (x, z) => toWorld(b, x, z), b.a);
    for (const g of paved.slice(snap.paved)) g.applyMatrix4(MATRIX);
    for (const g of walk.slice(snap.walk)) g.applyMatrix4(MATRIX);
    for (const g of kerb.slice(snap.kerb)) g.applyMatrix4(MATRIX);
    for (const g of grass.slice(snap.grass)) g.applyMatrix4(MATRIX);
    for (const [k, list] of Object.entries(walls)) for (const g of list.slice(snap.walls[k])) g.applyMatrix4(MATRIX);
    for (const [k, list] of Object.entries(inst)) for (const e of list.slice(snap.inst[k])) {
      const iz = k === 'tank' ? 2 : k === 'cloth' ? 2 : 1;
      const [x, z] = toWorld(b, e[0], e[iz]); e[0] = x; e[iz] = z;
      if (k in rot) e[rot[k]] += b.a;
    }
    for (const e of buildings.slice(snap.buildings)) {
      const poly = (e.poly || [[e.x0, e.z0], [e.x1, e.z0], [e.x1, e.z1], [e.x0, e.z1]]).map(([x, z]) => toWorld(b, x, z));
      e.poly = poly; e.x0 = Math.min(...poly.map((p) => p[0])); e.x1 = Math.max(...poly.map((p) => p[0])); e.z0 = Math.min(...poly.map((p) => p[1])); e.z1 = Math.max(...poly.map((p) => p[1]));
    }
    for (const e of labels.slice(snap.labels)) { const [x, z] = toWorld(b, e.x, e.z); e.x = x; e.z = z; }
    for (const e of signs.slice(snap.signs)) { const [x, z] = toWorld(b, e.x, e.z); e.x = x; e.z = z; e.a = b.a; }
    for (const o of extras.slice(snap.extras)) o.applyMatrix4(MATRIX);
    for (const o of scene.children.slice(snap.scene)) o.applyMatrix4(MATRIX);
    if (b.style !== 'puerto' && !b.noWalk) sidewalks.add({ cx: b.cx, cz: b.cz, hx: b.hw, hz: b.hd, a: b.a, h: 0, rc: blockRadii }); // (rc: its rounded corners)
  }
  F = null;

  // -------------------------------------------------- roads: markings, lamps, trees, Prado median, patches, lights
  const N = graph.nodes;
  const horizEdge = (a, b) => Math.abs(N[a].z - N[b].z) < 0.5;
  const crossW = (id, horiz) => { let w = 0; for (const e of N[id].adj) if (horizEdge(id, e.to) !== horiz) w = Math.max(w, e.w); return w; };
  const lampAt = (x, z, toX, toZ, y) => inst.lamp.push([x, z, Math.atan2(toX, toZ), y]); // (lamps.js gives each its collision box)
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
  // Roads (roads.js): one asphalt surface over every street of the plan, trimmed at the junctions and filled in between, with paint,
  // medians, lamps, trees and wires placed along each street whatever way it runs.
  const paint = []; // [x, z, across, along, angle, colour]
  // Zebra crossings only where a big avenue (14 m or more) meets another wide street: about a hundred junctions, not every corner.
  const zebraAt = (n) => n.adj.length > 2 && n.adj.some((e) => e.w >= 14) && n.adj.filter((e) => e.w >= 11).length >= 2;
  /** Is a zebra stripe at (x, z), on the street from node `id` towards `to`, clear of every other street at that junction? (At a slanted
   *  junction the crossings of two streets would otherwise run into each other.) */
  const zebraClear = (id, to, x, z) => N[id].adj.every((e) => {
    if (e.to === to) return true;
    const n = N[id], E = N[e.to], l = Math.hypot(E.x - n.x, E.z - n.z) || 1, ex = (E.x - n.x) / l, ez = (E.z - n.z) / l;
    const t = (x - n.x) * ex + (z - n.z) * ez, d = t < 0 ? Math.hypot(x - n.x, z - n.z) : Math.abs((x - n.x) * ez - (z - n.z) * ex);
    return d > e.w / 2 + 1.4;
  });
  const mouth = (id, other) => {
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
    const WHITE = '#ebe5d2', YELLOW = '#d9b54a';
    const strip = (color, s, o, across, along) => { const [x, z] = at(s, o); paint.push([x, z, across, along, ang, color]); };
    // manholes on most streets (the asphalt's own shader does the patches, the gutters and the wheel paths)
    if (r() < 0.6) { const [x, z] = at(s0 + 3 + r() * Math.max(1, s1 - s0 - 6), (r() < 0.5 ? -1 : 1) * w * 0.22); inst.manhole.push([x, z, r() * 6]); }
    if (w >= 11) {
      // Havana's crossings: yellow bars with white between them
      for (let o = -w / 2 + 0.9, k = 0; o <= w / 2 - 0.9; o += 0.55, k++) {
        const col = k % 2 ? WHITE : YELLOW;
        if (zebraAt(N[a]) && zebraClear(a, b, ...at(s0 + 1.8, o))) strip(col, s0 + 1.8, o, 0.55, 2.6);
        if (zebraAt(N[b]) && zebraClear(b, a, ...at(s1 - 1.8, o))) strip(col, s1 - 1.8, o, 0.55, 2.6);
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
          for (let s = m0 + 7.5; s < m1 - 2; s += 18) { const [x, z] = at(s, 0.9); lampAt(x, z, px, pz, MEDIAN_H); }
          for (let s = m0 + 12; s < m1 - 2; s += 18) { const [x, z] = at(s, -1.2); benchAt(x, z, px, pz, MEDIAN_H); }
        }
      } else if (w >= 16) { if (s1 - s0 > 9) for (const o of [-0.18, 0.18]) strip(YELLOW, (s0 + s1) / 2, o, 0.12, s1 - s0 - 8); }
      else for (let s = s0 + 5; s < s1 - 5; s += 7) strip(WHITE, s + 1.5, 0, 0.15, 3);
      for (const side of [-1, 1]) {
        if (st.median || (st.malecon && (side < 0) === (dx > 0))) continue; // the sea side of the Malecón has no lamps
        const o = side * (w / 2 + 0.6);
        for (let s = s0 + 9; s < s1 - 7; s += 24) { const [x, z] = at(s, o); lampAt(x, z, -px * side, -pz * side); }
        if (st.style === 'vedado') for (let s = s0 + 12; s < s1 - 4; s += 12) { if ((s - s0 - 6) % 24 < 3) continue; const [x, z] = at(s, side * (w / 2 + 1.1)); (r() < 0.25 ? inst.flam : inst.tree).push([x, z, 0.85 + r() * 0.4]); }
      }
    } else if (w >= 8) {
      for (let s = s0 + 4; s < s1 - 4; s += 7) strip(WHITE, s + 1.5, 0, 0.12, 2);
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
  }
  // the asphalt itself (one surface, nothing drawn twice) and the paint on it
  buildStreets(scene, graph);
  buildPaint(scene, paint);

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
  // west of the old map the sea wall follows the island's shore past Vedado to Miramar, a promenade along it (the river mouth stays open)
  for (const pts of SEAWALL_PTS) for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / len, dz = (bz - az) / len;
    if (ax > -436 || riverDist((ax + bx) / 2, (az + bz) / 2) < RIVER_W / 2 + 6) continue;
    laid(ax - dx * 0.3, az - dz * 0.3, bx + dx * 0.3, bz + dz * 0.3, 1.6, -1.5, 1.0, '#ddd3bb', true, 0.8);
    laid(ax - dx * 0.3, az - dz * 0.3, bx + dx * 0.3, bz + dz * 0.3, 7.6, -0.4, 0.13, '#cfc6b0', false, 5.4);
    for (let s = 0; s < len; s += 3) inst.rock.push([ax + dx * s + dz * (2.1 + r() * 2.4), az + dz * s - dx * (2.1 + r() * 2.4), 0.7 + r() * 1.1]);
    if (i % 2 === 0) { const x = (ax + bx) / 2 - dz * 8.6, z = (az + bz) / 2 + dx * 8.6; inst.lamp.push([x, z, Math.atan2(-dz, dx), 0.13]); }
    else benchAt((ax + bx) / 2 - dz * 2.6, (az + bz) / 2 + dx * 2.6, dz, -dx, 0.13);
  }
  // the little squares left where an avenue cuts a block's corner off (world.js: `wedge`): paved, a tree or two, a bench
  for (const b of blocks) {
    if (!b.wedge) continue;
    const g = prism(b.wedge, -0.3, 0.12, '#d2c8b0'), pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) if (nor.getY(i) > 0.5) uv.setXY(i, pos.getX(i) / 2, pos.getZ(i) / 2);
    paved.push(g);
    let area = 0; for (let i = 0; i < b.wedge.length; i++) { const p = b.wedge[i], q = b.wedge[(i + 1) % b.wedge.length]; area += p[0] * q[1] - q[0] * p[1]; }
    area = Math.abs(area) / 2 - b.hw * b.hd * 4;
    // a point well inside the wedge, off the block: the wedge's centroid pulled away from the block's centre
    const [mx, mz] = centroid(b.wedge), ox = mx - b.cx, oz = mz - b.cz, ol = Math.hypot(ox, oz) || 1, k = Math.min(Math.max(b.hw, b.hd) + 3, ol + 4);
    const tx = b.cx + (ox / ol) * k, tz = b.cz + (oz / ol) * k, ex = tx - b.cx, ez = tz - b.cz;
    const offBlock = Math.abs(ex * b.c - ez * b.s) > b.hw + 1.5 || Math.abs(ex * b.s + ez * b.c) > b.hd + 1.5;
    if (area > 90 && offBlock && pointInPoly(b.wedge, tx, tz)) { (r() < 0.35 ? inst.flam : inst.tree).push([tx, tz, 0.8 + r() * 0.3]); if (r() < 0.6) benchAt(tx + (ox / ol) * 2.2, tz + (oz / ol) * 2.2, -ox, -oz, 0.12); }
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
  if (STONED) { add(dressedGeo, dressedMaterial()); trim.build(scene); } // roof slabs and parapets; the carved stonework near the camera
  const paving = pavingTex(), slabs = surfaceMaps(paving, { normal: 3, soften: 1, rough: [0.8, 1] }); // pavement slabs: sunken joints
  add(paved, wettable(new THREE.MeshStandardMaterial({ map: paving, normalMap: slabs.normalMap, roughnessMap: slabs.roughnessMap, vertexColors: true, roughness: 1 }), 0.35), false);
  add(walk.filter(Boolean), sidewalkMaterial(), false); // the sett paving of every sidewalk, plaza and park path
  add(kerb.filter(Boolean), kerbMaterial(), false);    // the granite kerbs
  buildFills(scene, fills);             // asphalt in the street corners the kerbs' curves leave free
  add(grass, lawnMaterial(), false); // the lawns: ground rendered from the grass scan's own clumps (grass.js)
  if (keepOff) { // (refine.js) every lamp, tree and bench: not on a carriageway (a median's own strip is fine), not in a house
    const BH = new Map(), BC = 16;
    for (const b of buildings) for (let i = Math.floor(b.x0 / BC); i <= Math.floor(b.x1 / BC); i++) for (let j = Math.floor(b.z0 / BC); j <= Math.floor(b.z1 / BC); j++) { const k = i * 65536 + j; let l = BH.get(k); if (!l) BH.set(k, (l = [])); l.push(b); }
    const inHouse = (x, z, m) => {
      for (const b of BH.get(Math.floor(x / BC) * 65536 + Math.floor(z / BC)) || []) {
        if (x < b.x0 - m || x > b.x1 + m || z < b.z0 - m || z > b.z1 + m) continue;
        const P = b.poly || [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]]; if (pointInPoly(P, x, z)) return true;
        for (let i = 0; i < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length], ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); if (Math.hypot(ax + ex * t - x, az + ez * t - z) < m) return true; }
      }
      return false;
    };
    const onRoad = (x, z, slack) => { const [d, e] = keepOff.depth(x, z); return d > slack && !(e?.tag === 'median' && e.hw - d < 2.3); };
    const nT = () => inst.tree.length + inst.palm.length + inst.flam.length + inst.royal.length, before = { lamp: inst.lamp.length, bench: inst.bench.length, tree: nT() };
    inst.lamp = inst.lamp.filter(([x, z]) => !onRoad(x, z, 0.15) && !inHouse(x, z, 0.35));
    const LH = new Map(); for (const [x, z] of inst.lamp) { const k = Math.floor(x / 8) * 65536 + Math.floor(z / 8); let l = LH.get(k); if (!l) LH.set(k, (l = [])); l.push([x, z]); }
    const byLamp = (x, z) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [lx, lz] of LH.get((Math.floor(x / 8) + i) * 65536 + Math.floor(z / 8) + j) || []) if (Math.hypot(lx - x, lz - z) < 1.8) return true; return false; };
    for (const k of ['tree', 'palm', 'flam', 'royal']) inst[k] = inst[k].filter(([x, z]) => !onRoad(x, z, 0.3) && !inHouse(x, z, 0.6) && !byLamp(x, z));
    inst.bench = inst.bench.filter(([x, z]) => !onRoad(x, z, 0.1) && !inHouse(x, z, 0.3));
    console.info('refine: kept off the road', { buildings: skippedB, lamps: before.lamp - inst.lamp.length, benches: before.bench - inst.bench.length, trees: before.tree - nT() });
  }

  // -------------------------------------------------- instanced details
  const instanced = (geo, material, mats, shadow = true) => {
    if (!mats.length) return null;
    const m = new THREE.InstancedMesh(geo, material, mats.length);
    mats.forEach((mx, i) => m.setMatrixAt(i, mx)); m.castShadow = shadow; m.receiveShadow = !shadow; scene.add(m); return m;
  };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  // manhole covers: cast iron set into the asphalt (they get wet with the street, without puddles of their own)
  const iron = manholeTex();
  instanced(new THREE.CircleGeometry(0.42, 24).rotateX(-Math.PI / 2), wettable(std('#ffffff', { map: iron, normalMap: surfaceMaps(iron, { normal: 4, soften: 1 }).normalMap, metalness: 0.55, roughness: 0.55,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 0), inst.manhole.map(([x, z, ry]) => M4(x, PAINT_Y + 0.001, z, 1, 1, 1, ry)), false);
  // contact shadows: pavement strips along walls, blobs under trees
  const blobMat = (map, opacity) => new THREE.MeshBasicMaterial({ color: '#000000', alphaMap: map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  instanced(flat, blobMat(gradTex(false), 0.42), inst.ao.map(([x, z, sx, sz, ry]) => M4(x, 0.158, z, sx, 1, sz, ry)), false);
  const blobs = [...inst.tree, ...inst.palm, ...inst.flam, ...inst.royal].map(([x, z, s = 1]) => { const k = 2.6 * s; return M4(x, sidewalks.pointIn(x, z) ? 0.21 : 0.02, z, k, 1, k); });
  instanced(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), blobMat(gradTex(true), 0.4), blobs, false);
  // trees and palms (foliage.js): bark, limbs and leaf-card crowns, palms with ringed curving trunks and frond crowns, a dark core inside
  // each canopy so it never looks hollow; all of it bends in the wind (shadows too), and a tree a car hits swings and sheds leaves
  // (its collision box is marked, car.js tells foliage.js)
  const planted = { tree: [], palm: [], flam: [], royal: [] };
  const trunk = (x, z, hw, h) => { collide(x - hw, z - hw, x + hw, z + hw, h, true).tree = true; trees.push([x, z]); };
  for (const [x, z, s = 1] of inst.tree) { trunk(x, z, 0.3, 4); planted.tree.push([x, z, s, r() * 6]); }
  for (const [x, z] of inst.palm) { trunk(x, z, 0.25, 4); const s = 0.9 + r() * 0.35; planted.palm.push([x, z, s, r() * 6]); }
  for (const [x, z, s = 1] of inst.flam) { trunk(x, z, 0.3, 4); planted.flam.push([x, z, s, r() * 6]); } // flamboyán: wide, flat, flame-red crown
  for (const [x, z, s = 1] of inst.royal) { trunk(x, z, 0.3, 6); planted.royal.push([x, z, s, r() * 6]); } // royal palms: tall pale trunks, green crownshaft
  plantTrees(scene, planted);
  startLeaves(scene);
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
  // street lamps (lamps.js): cast-iron posts with glazed lanterns, standing on the paving (or the Prado's median), near ones in full detail
  const streetLamps = buildLamps(scene, inst.lamp.map(([x, z, ry, y]) => [x, z, ry, y ?? (sidewalks.pointIn(x, z) ? WALK_Y : 0)]), collide);
  // after dark every lamp lights up: a halo round the lantern and a warm pool of light on the ground under it (lampGlow, driven by the clock);
  // a lamp that flickers or is knocked down takes its halo and pool with it
  let lampGlow = (v) => streetLamps.setNight(v);
  if (inst.lamp.length) {
    const gc = document.createElement('canvas'); gc.width = gc.height = 128;
    const gx = gc.getContext('2d'), grad = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [s, a] of [[0, 1], [0.22, 0.6], [0.55, 0.16], [1, 0]]) grad.addColorStop(s, `rgba(255,255,255,${a})`);
    gx.fillStyle = grad; gx.fillRect(0, 0, 128, 128);
    const glowMap = new THREE.CanvasTexture(gc); glowMap.colorSpace = THREE.SRGBColorSpace;
    const bulbs = streetLamps.bulbs; // [x, z, y of the bulb]
    const poolMat = new THREE.MeshBasicMaterial({ map: glowMap, color: '#ffc470', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, bulbs.length);
    bulbs.forEach(([x, z], i) => { pools.setMatrixAt(i, M4(x, 0.3, z, 13, 1, 13)); pools.setColorAt(i, new THREE.Color(1, 1, 1)); });
    pools.frustumCulled = false; pools.renderOrder = 3; pools.visible = false; scene.add(pools);
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.flatMap(([x, z, y]) => [x, y, z]), 3));
    hg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(bulbs.length * 3).fill(1), 3));
    const haloMat = new THREE.PointsMaterial({ map: glowMap, color: '#ffd08a', size: 2.6, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, vertexColors: true });
    const halos = new THREE.Points(hg, haloMat); halos.frustumCulled = false; halos.renderOrder = 3; halos.visible = false; scene.add(halos);
    lampGlow = (v) => { streetLamps.setNight(v); poolMat.opacity = 0.62 * v; haloMat.opacity = 0.95 * v; pools.visible = halos.visible = v > 0.02; };
    const hc = hg.attributes.color, gcol = new THREE.Color();
    streetLamps.onLevel = (i, g) => { // (additive: black is no light at all)
      pools.setColorAt(i, gcol.setRGB(g, g, g)); pools.instanceColor.needsUpdate = true;
      hc.setXYZ(i, g, g, g); hc.needsUpdate = true;
    };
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
  const gGeo = new THREE.ShapeGeometry(new THREE.Shape(LAND.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2);
  const gu = gGeo.attributes.uv, gq = gGeo.attributes.position; for (let i = 0; i < gu.count; i++) gu.setXY(i, gq.getX(i) / 8, gq.getZ(i) / 8);
  const ground = new THREE.Mesh(gGeo, lawnMaterial(true)); // the ground between the streets: dry, dusty grass (grass.js)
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

  for (const d of layout.districts || DISTRICTS) { const c = d.label || d.poly.reduce((s, p) => [s[0] + p[0] / d.poly.length, s[1] + p[1] / d.poly.length], [0, 0]); labels.push({ text: d.name, x: c[0], z: c[1], kind: 'district' }); }

  const spray = [];
  let t = 0;
  function update(dt, cam) {
    t += dt;
    trim?.update(cam);    // the carved stonework is drawn near the camera only
    for (const w of spinners) w.rotation.z += dt * 0.09; // Coney Island's big wheel
    updateTrees(dt, cam); // knocked trees swinging back, falling leaves
    streetLamps.update(dt, cam); // near lamps in full detail, flickering, knocked lamps shuddering or falling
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
  // the grass (grass.js): blades on every lawn round the camera, and sparser on the open ground of the old town (not on a street, a
  // pavement or anything solid)
  const openGround = (x, z) => (pointInPoly(LAND, x, z) && !onStreet(x, z) && !sidewalks.pointIn(x, z) ? 0 : null);
  const grassArea = grassField(scene, lawns, { ground: openGround, blocked: (x, z) => !!grid.pointIn(x, z) });
  const lamps = streetLamps.bulbs; // [x, z, y]: the bulb in its lantern on top of the post
  return { blocks, buildings, sidewalks, labels, trees, update, roads, districts: layout.districts, sky, sunDisc, sunDir, lamps, lampMat: null, lampGlow, streetLamps, lampLevel: (i) => streetLamps.level(i), grass: grassArea };
}

/** The facade kit (textures, palettes, the prism builder) for the reserve map in newmap/: read-only access, changes nothing here. */
export function facadeKit() {
  if (!TEX.deco) buildTextures();
  return { TEX, PAL, FLOOR_H, UPPER, GROUND, BAY, tinted, prism, offsetPoly, colorize, shade, shopKind, STONE, dressedMaterial };
}
