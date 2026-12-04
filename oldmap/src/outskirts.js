// The countryside west and south of Havana: long, wide highways with palms, cane fields and farm houses.
import * as THREE from 'three';
import { SEAWALL_Z, RIVER } from './world.js';
import { rng, pick } from './util.js';

// Straight roads [x0, z0, x1, z1, width]. Those leaving the city keep the width of the street they continue.
export const ROADS = [
  [-1000, -223, -290, -223, 16],  // the Malecón carries on west
  [-1000, 37, -290, 37, 11],
  [-1000, 250, -290, 250, 12],
  [-1000, -223, -1000, 700, 22],  // western autopista
  [-640, -223, -640, 700, 18],    // middle autopista
  [-1000, 700, 176, 700, 22],     // southern autopista
  [-290, 250, -290, 700, 12],
  [-82, 250, -82, 700, 11],
  [70, 250, 70, 700, 18],
  [176, 250, 176, 700, 10],
];
export const OUTER = { minX: -1115, maxX: 297, maxZ: 815 };
const STEP = 90; // longest stretch between road graph nodes (traffic spawns on these)
// Clear ground that scenery must leave free (the barns used as hideouts).
const KEEP_CLEAR = [[-1045, 300], [-420, 660]];

const horizontal = (r) => r[1] === r[3];
/** Points where road `a` meets any other road, as distances along `a` with the other road's width. */
function crossings(a) {
  const h = horizontal(a), out = [];
  for (const b of ROADS) {
    if (horizontal(b) === h) continue;
    const x = h ? b[0] : a[0], z = h ? a[1] : b[1];
    const [hr, vr] = h ? [a, b] : [b, a];
    if (x < hr[0] - 0.5 || x > hr[2] + 0.5 || z < vr[1] - 0.5 || z > vr[3] + 0.5) continue;
    out.push({ s: h ? x - a[0] : z - a[1], w: b[4] });
  }
  return out;
}

function buildGraph(graph) {
  const find = (x, z) => graph.nodes.find((n) => Math.abs(n.x - x) < 0.6 && Math.abs(n.z - z) < 0.6);
  const node = (x, z) => {
    let n = find(x, z);
    if (!n) { n = { id: graph.nodes.length, x, z, adj: [], rural: true }; graph.nodes.push(n); }
    return n;
  };
  const link = (a, b, w) => {
    if (a === b || a.adj.some((e) => e.to === b.id)) return;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    a.adj.push({ to: b.id, w, len }); b.adj.push({ to: a.id, w, len }); graph.edges.push([a.id, b.id, len]);
  };
  for (const r of ROADS) {
    const h = horizontal(r), len = h ? r[2] - r[0] : r[3] - r[1];
    const marks = [...new Set([0, len, ...crossings(r).map((c) => c.s)])].sort((p, q) => p - q);
    let last = null;
    for (let i = 0; i < marks.length - 1; i++) {
      const parts = Math.ceil((marks[i + 1] - marks[i]) / STEP);
      for (let k = 0; k <= parts; k++) {
        const s = marks[i] + ((marks[i + 1] - marks[i]) * k) / parts;
        const n = h ? node(r[0] + s, r[1]) : node(r[0], r[1] + s);
        if (last) link(last, n, r[4]);
        last = n;
      }
    }
  }
  graph.cache.clear();
}

function speckle(base, light, dark) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1500; i++) { g.fillStyle = Math.random() < 0.5 ? light : dark; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function buildOutskirts(scene, grid, graph, city) {
  const r = rng(1958);
  buildGraph(graph);
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, ...o });
  const box = (x0, z0, x1, z1, y0, y1, color, hit = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), std(color));
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; scene.add(m);
    if (hit) grid.add({ x0, z0, x1, z1, h: y1 });
    return m;
  };
  const sheet = (x0, z0, x1, z1, y, map, offset, tile) => {
    const t = map.clone(); t.needsUpdate = true; t.repeat.set((x1 - x0) / tile, (z1 - z0) / tile);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2),
      std('#ffffff', { map: t, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset }));
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = true; scene.add(m);
  };

  // ---- ground
  const grass = speckle('#7f9150', 'rgba(190,200,120,.45)', 'rgba(60,80,35,.45)');
  sheet(-1140, SEAWALL_Z, -297, 840, 0.006, grass, -0.2, 7);
  sheet(-297, 257, 297, 840, 0.006, grass, -0.2, 7);

  // ---- roads and markings
  const asphalt = speckle('#5d5a54', 'rgba(150,145,130,.35)', 'rgba(30,28,25,.35)');
  const white = [], yellow = [];
  ROADS.forEach((road, i) => {
    const [x0, z0, x1, z1, w] = road, h = horizontal(road), len = h ? x1 - x0 : z1 - z0, cross = crossings(road);
    const startExt = cross.find((c) => c.s < 0.5 && (h ? x0 : z0) !== (h ? -290 : 250))?.w / 2 || 0;
    const endExt = cross.find((c) => Math.abs(c.s - len) < 0.5 && !(h && x1 === -290))?.w / 2 || 0;
    if (h) sheet(x0 - startExt, z0 - w / 2, x1 + endExt, z0 + w / 2, 0.02 + i * 0.0007, asphalt, -1, 8);
    else sheet(x0 - w / 2, z0 - startExt, x0 + w / 2, z1 + endExt, 0.02 + i * 0.0007, asphalt, -1, 8);
    const clear = (s, half) => cross.every((c) => Math.abs(s - c.s) > c.w / 2 + half);
    const mark = (list, s, off, along, across) => {
      if (!clear(s, along / 2)) return;
      list.push(h ? [x0 + s, z0 + off, along, across] : [x0 + off, z0 + s, across, along]);
    };
    for (let s = 5; s < len; s += 9) {
      if (w >= 16) { mark(white, s, w / 4, 3.5, 0.16); mark(white, s, -w / 4, 3.5, 0.16); } else mark(white, s, 0, 3.5, 0.15);
    }
    for (let s = 3; s < len; s += 6) {
      mark(white, s, w / 2 - 0.5, 6, 0.16); mark(white, s, -w / 2 + 0.5, 6, 0.16);
      if (w >= 16) { mark(yellow, s, 0.2, 6, 0.13); mark(yellow, s, -0.2, 6, 0.13); }
    }
  });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const instanced = (geo, mat, list, place, shadow = true) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((item, i) => { const [x, y, z, sx = 1, sy = 1, sz = 1, ry = 0] = place(item); m.setMatrixAt(i, M.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, ry), S.set(sx, sy, sz))); });
    m.castShadow = shadow; m.receiveShadow = !shadow; scene.add(m); return m;
  };
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const [list, color] of [[white, '#ebe5d2'], [yellow, '#d9b54a']]) {
    instanced(flat, std(color, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), list, ([x, z, sx, sz]) => [x, 0.034, z, sx, 1, sz], false);
  }

  // ---- sea wall carries on along the coast
  box(-1140, SEAWALL_Z - 1.6, -312, SEAWALL_Z, -1.5, 1.0, '#ddd3bb', true);

  // ---- scenery, kept well back from the asphalt
  const roadGap = (x, z) => Math.min(...ROADS.map(([ax, az, bx, bz, w]) => {
    const dx = Math.max(ax - x, 0, x - bx), dz = Math.max(az - z, 0, z - bz);
    return Math.hypot(dx, dz) - w / 2;
  }));
  const rural = (x, z) => (x < -308 || z > 268) && x > OUTER.minX + 8 && x < OUTER.maxX - 12 && z > SEAWALL_Z + 8 && z < OUTER.maxZ - 8;
  const free = (x, z, margin) => rural(x, z) && roadGap(x, z) > margin && Math.abs(x - RIVER.x) > RIVER.w / 2 + 14 && KEEP_CLEAR.every(([hx, hz]) => Math.hypot(x - hx, z - hz) > 24);
  const scatter = (count, margin, fn) => {
    for (let n = 0, tries = 0; n < count && tries < count * 8; tries++) {
      const x = OUTER.minX + r() * (OUTER.maxX - OUTER.minX), z = SEAWALL_Z + r() * (OUTER.maxZ - SEAWALL_Z);
      if (free(x, z, margin)) { fn(x, z); n++; }
    }
  };

  const houses = [];
  scatter(60, 14, (x, z) => {
    if (houses.some((h) => Math.hypot(h.x - x, h.z - z) < 26)) return;
    const house = { x, z, w: 6 + r() * 5, d: 5 + r() * 3, h: 3 + r() * 1.5, color: pick(r, ['#e8a598', '#f2c46d', '#7fc8c0', '#e9d8a6', '#9fc5a8', '#f0e2c8', '#86b3c9']) };
    houses.push(house);
    box(x - house.w / 2, z - house.d / 2, x + house.w / 2, z + house.d / 2, 0, house.h, house.color, true);
    box(x - 0.6, z + house.d / 2, x + 0.6, z + house.d / 2 + 0.08, 0, 2.2, '#5e3f27');
  });
  const roofs = instanced(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4), std('#ffffff', { flatShading: true }), houses, (h) => [h.x, h.h + 1.1, h.z, h.w / Math.SQRT2 + 0.7, 2.2, h.d / Math.SQRT2 + 0.7]);
  const roofColor = new THREE.Color();
  houses.forEach((_, i) => roofs.setColorAt(i, roofColor.set(['#b3593b', '#9a7a4c', '#7c8584'][i % 3])));

  const clearOfHouses = (x, z) => houses.every((h) => Math.abs(h.x - x) > h.w / 2 + 2 || Math.abs(h.z - z) > h.d / 2 + 2);
  // royal palms line the highways
  const palms = [];
  for (const road of ROADS) {
    const [x0, z0, x1, z1, w] = road, h = horizontal(road), len = h ? x1 - x0 : z1 - z0;
    for (let s = 20; s < len - 10; s += 30) {
      for (const side of [-1, 1]) {
        const off = side * (w / 2 + 3.5), x = h ? x0 + s : x0 + off, z = h ? z0 + off : z0 + s;
        if (rural(x, z) && roadGap(x, z) > 3 && clearOfHouses(x, z) && Math.abs(x - RIVER.x) > RIVER.w / 2 + 2) palms.push([x, z, 0.8 + r() * 0.3]);
      }
    }
  }
  for (const [x, z] of palms) grid.add({ x0: x - 0.3, z0: z - 0.3, x1: x + 0.3, z1: z + 0.3, h: 6, small: true });
  instanced(new THREE.CylinderGeometry(0.2, 0.32, 11, 7).translate(0, 5.5, 0), std('#cfc8b8'), palms, ([x, z, s]) => [x, 0, z, s, s, s]);
  instanced(new THREE.ConeGeometry(3.2, 1.8, 8, 1, true).translate(0, 11.4, 0), std('#4e7a35', { flatShading: true, side: THREE.DoubleSide }), palms, ([x, z, s]) => [x, 0, z, s, s, s, x + z]);

  const trees = [];
  scatter(520, 8, (x, z) => { if (clearOfHouses(x, z)) trees.push([x, z, 0.8 + r() * 0.7]); });
  for (let x = OUTER.minX - 4; x < OUTER.maxX; x += 7) trees.push([x, OUTER.maxZ + 3 + r() * 5, 1.2 + r() * 0.6]);
  for (let z = SEAWALL_Z + 10; z < OUTER.maxZ; z += 7) trees.push([OUTER.minX - 3 - r() * 5, z, 1.2 + r() * 0.6]);
  for (const [x, z] of trees) grid.add({ x0: x - 0.3, z0: z - 0.3, x1: x + 0.3, z1: z + 0.3, h: 4, small: true });
  instanced(new THREE.CylinderGeometry(0.16, 0.26, 3, 6).translate(0, 1.5, 0), std('#6b4f36'), trees, ([x, z, s]) => [x, 0, z, s, s, s]);
  instanced(new THREE.IcosahedronGeometry(2.1, 0).translate(0, 4.3, 0), std('#4f6e36', { flatShading: true }), trees, ([x, z, s]) => [x, 0, z, s, s, s, x * 3]);

  const cane = [];
  scatter(70, 12, (cx, cz) => {
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const x = cx + i * 2.2 + r(), z = cz + j * 2.2 + r();
      if (free(x, z, 4) && clearOfHouses(x, z)) cane.push([x, z, 0.8 + r() * 0.5]);
    }
  });
  instanced(new THREE.ConeGeometry(0.7, 2.2, 5).translate(0, 1.1, 0), std('#a5ae4e', { flatShading: true }), cane, ([x, z, s]) => [x, 0, z, s, s, s, x], false);

  // ---- invisible edges of the world
  grid.add({ x0: OUTER.minX - 30, z0: SEAWALL_Z - 4, x1: OUTER.minX, z1: OUTER.maxZ + 30, h: 30, small: true });
  grid.add({ x0: OUTER.minX, z0: OUTER.maxZ, x1: OUTER.maxX + 20, z1: OUTER.maxZ + 30, h: 30, small: true });
  grid.add({ x0: OUTER.maxX, z0: 262, x1: OUTER.maxX + 20, z1: OUTER.maxZ, h: 30, small: true });

  city.labels.push(
    { text: 'AUTOPISTA OESTE', x: -1000, z: 140, kind: 'street' }, { text: 'AUTOPISTA SUR', x: -420, z: 700, kind: 'street' },
    { text: 'CAMPO', x: -820, z: 480, kind: 'district' },
  );
  city.outskirts = {
    paint(g, X, Z, MS) {
      g.fillStyle = '#c9d3a3'; g.fillRect(X(-1130), Z(SEAWALL_Z), (297 + 1130) * MS, (830 - SEAWALL_Z) * MS);
      g.strokeStyle = 'rgba(60,45,30,.55)'; g.lineWidth = 2;
      const rect = ([x0, z0, x1, z1, w]) => [X(x0 - w / 2), Z(z0 - w / 2), (x1 - x0 + w) * MS, (z1 - z0 + w) * MS];
      for (const road of ROADS) g.strokeRect(...rect(road));
      g.fillStyle = '#f6eed8';
      for (const road of ROADS) g.fillRect(...rect(road));
      g.fillStyle = '#cdb08f';
      for (const h of houses) g.fillRect(X(h.x - h.w / 2), Z(h.z - h.d / 2), h.w * MS, h.d * MS);
    },
  };
}
