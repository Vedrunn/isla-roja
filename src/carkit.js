// Shared assembly for the detailed cars: materials, geometry unpacking, two detail levels,
// police lamps and a driver. Each car module supplies only data.
import * as THREE from 'three';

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

let env = null, common = null;
function shared() {
  if (common) return common;
  env = reflection();
  common = [ // draw groups 2..6
    std({ vertexColors: true, roughness: 0.55, metalness: 0.05, envMap: env, envMapIntensity: 0.1 }),
    std({ vertexColors: true, roughness: 0.16, metalness: 0.95, envMap: env, envMapIntensity: 1.15 }),
    std({ vertexColors: true, roughness: 0.05, metalness: 0.2, envMap: env, transparent: true, opacity: 0.26, depthWrite: false }),
    std({ vertexColors: true, roughness: 0.15, metalness: 0.2, emissive: '#fff0b0', emissiveIntensity: 0.45 }),
    std({ vertexColors: true, roughness: 0.2, metalness: 0.2, emissive: '#ff2020', emissiveIntensity: 0.35 }),
  ];
  return common;
}

/** After dark: brighter headlights and tail lamps, and the chrome stops reflecting a daytime sky. k is 0 by day, 1 at night. */
export function setKitGlow(k) {
  if (!common) return;
  common[3].emissiveIntensity = 0.45 + 2.4 * k; common[4].emissiveIntensity = 0.35 + 1.1 * k;
  common[0].envMapIntensity = 0.1 * (1 - 0.9 * k); common[1].envMapIntensity = 1.15 * (1 - 0.88 * k); common[2].envMapIntensity = 1 - 0.9 * k;
}

const cache = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };
const paints = new Map(), pictures = new Map(), plates = new Map(), geometry = new Map();
const paint = (color) => cache(paints, color, () => std({ color, roughness: 0.42, metalness: 0.05, envMap: env, envMapIntensity: 0.12 }));

function texture(t) { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t; }
const picture = (url) => cache(pictures, url, () => std({ map: texture(new THREE.TextureLoader().load(url)), roughness: 0.5 }));

/** A made-up private plate, drawn once per number and reused. */
const plate = (n) => cache(plates, n, () => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#ecece4'; g.fillRect(0, 0, 256, 96);
  g.strokeStyle = '#1e1e1e'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 86);
  g.fillStyle = '#141414'; g.font = 'bold 52px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(`P ${100 + ((n * 137) % 899)} ${100 + ((n * 311) % 899)}`, 128, 52, 220);
  return std({ map: texture(new THREE.CanvasTexture(c)), roughness: 0.5 });
});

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
/** The driver, visible whenever someone is at the wheel. The player is Calvin in his white guayabera. */
export function driverFigure({ x, y, z, hat }) {
  const g = new THREE.Group(), clothes = [];
  const mat = (color) => cache(cloth, color, () => std({ color, roughness: 0.8 }));
  const own = mat('#f4f0e4'), other = mat(SHIRTS[(Math.random() * SHIRTS.length) | 0]), shirt = own;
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

/** Same shape as the box-car builders in car.js: { group, body, wheels, pivots, lights, seat }. */
export function makeCar(data, c1, c2) {
  const [matte, chrome, glass, head, tail] = shared();
  const number = data.randomPlate ? plate((Math.random() * 24) | 0) : null;
  const materialFor = (group) => {
    if (group === 0) return paint(c1);
    if (group === 1) return paint(c2);
    if (group === 10 && number) return number;
    if (group >= 10) return picture(data.images[IMAGE_KEYS[group - 10]]);
    return [matte, chrome, glass, head, tail][group - 2];
  };
  const meshes = (packed) => {
    const g = new THREE.Group();
    for (const { group, geo } of unpack(data.palette, packed)) {
      const m = new THREE.Mesh(geo, materialFor(group));
      m.castShadow = group !== 4;
      g.add(m);
    }
    return g;
  };
  const levels = (near, far) => {
    const lod = new THREE.LOD();
    lod.addLevel(meshes(near), 0); lod.addLevel(meshes(far), FAR);
    return lod;
  };

  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  body.add(levels(data.body, data.far));
  const seat = driverFigure(data.driver); body.add(seat);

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
    flip.add(levels(data.wheel, data.farWheel));
    wheels.push(spin);
    if (z > 0) pivots.push(pivot);
  }
  return { group, body, wheels, pivots, lights, seat };
}
