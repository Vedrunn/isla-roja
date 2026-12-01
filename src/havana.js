// Havana as it is on the plan: the far side of the harbour (Casablanca, the Cabaña, Cristo, Regla), the Almendares river
// in the west, the Colón cemetery, the University, the Castillo de la Punta, and the names of the big avenues.
import * as THREE from 'three';
import { RIVER, SEAWALL_Z, toWorld } from './world.js';
import { ROADS } from './outskirts.js';
import { rng, pick } from './util.js';

const mats = {};
const M = (color, o = {}) => { const k = color + JSON.stringify(o); return (mats[k] ??= new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...o })); };
function speckle(base, light, dark, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 12; i++) { g.fillStyle = Math.random() < 0.5 ? light : dark; g.fillRect(Math.random() * size, Math.random() * size, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function tablet(w, h, bg, fg, text, size) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  do { g.font = `700 ${size}px Oswald, Impact, sans-serif`; size -= 2; } while (size > 12 && g.measureText(text).width > w - 36); // shrink to fit
  g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** The far shore of the harbour, east of the channel. Coordinates are the game's (x east, z south). */
export const FAR_SHORE = [[430, -214], [900, -214], [900, 760], [585, 760], [545, 560], [505, 380], [470, 210], [440, 20]];
export { RIVER };

export function buildHavana(scene, grid, graph, city) {
  const r = rng(1959);
  const add = (m) => { scene.add(m); return m; };
  const solid = (x0, z0, x1, z1, y0, y1, color, hit = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), M(color));
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; scene.add(m);
    if (hit) grid.add({ x0, z0, x1, z1, h: y1 });
    return m;
  };
  const sign = (text, x, y, z, w = 9, h = 2.2, ry = 0, bg = '#1c1a16', fg = '#efe3c6') => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tablet(512, Math.round(512 * h / w), bg, fg, text, 54), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m;
  };
  const inst = (geo, mat, list, place) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
    list.forEach((it, i) => { const [x, y, z, sx, sy, sz, ry] = place(it); m.setMatrixAt(i, M4.compose(V.set(x, y, z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry || 0), S.set(sx, sy, sz))); });
    m.castShadow = true; m.receiveShadow = true; scene.add(m); return m;
  };

  // ------------------------------------------------------------ the far side of the harbour
  {
    const shape = new THREE.Shape(FAR_SHORE.map(([x, z]) => new THREE.Vector2(x, -z)));
    const land = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: speckle('#9a9a64', 'rgba(210,200,130,.4)', 'rgba(70,90,40,.4)'), roughness: 1 }));
    land.material.map.repeat.set(0.02, 0.02); land.position.y = 0.03; land.receiveShadow = true; add(land);
    // the ridge of La Cabaña with its fortress, and the hill of Cristo
    for (const [x, z, rx, rz, h, color] of [[520, -120, 85, 90, 34, '#7f9b5a'], [610, -40, 120, 130, 26, '#86a05e'], [540, 120, 90, 120, 16, '#8aa563']]) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(rx, h, rz), M(color, { flatShading: true }));
      hill.position.set(x, 0, z); hill.receiveShadow = true; add(hill);
    }
    const stone = '#b8a67e';
    for (const [x0, z0, x1, z1] of [[490, -176, 565, -172.5], [490, -176, 493.5, -116], [561.5, -176, 565, -116], [490, -119.5, 565, -116]]) solid(x0, z0, x1, z1, 8, 34.5, stone, false);
    solid(505, -160, 548, -132, 30, 37, '#a99971', false);
    sign('LA CABAÑA', 527, 41, -115.5, 14, 3, 0);
    // Cristo de La Habana: a white statue with open arms on the hill
    const cx = 535, cz = -75, base = 31;
    solid(cx - 3, cz - 3, cx + 3, cz + 3, base - 1, base + 3, '#d9d4c4', false);
    add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 12, 10).translate(0, base + 9, 0), M('#f2efe6')), { castShadow: true })).position.set(cx, 0, cz);
    add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(11, 0.9, 1), M('#f2efe6')), { castShadow: true })).position.set(cx, base + 13.4, cz);
    add(Object.assign(new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), M('#f2efe6')), { castShadow: true })).position.set(cx, base + 16, cz);
    city.labels.push({ text: 'CRISTO', x: 535, z: -75, kind: 'poi' });
    // Casablanca and Regla: coloured houses all along the shore
    const houses = [];
    for (let n = 0; n < 520; n++) {
      const z = -190 + r() * 930; // shoreline x at this z, by interpolating the outline
      let x0 = 440;
      for (let i = 0; i < FAR_SHORE.length; i++) { const [ax, az] = FAR_SHORE[i], [bx, bz] = FAR_SHORE[(i + 1) % FAR_SHORE.length]; if ((az - z) * (bz - z) <= 0 && az !== bz && ax !== 900 && bx !== 900) x0 = ax + ((bx - ax) * (z - az)) / (bz - az); }
      const x = x0 + 8 + Math.pow(r(), 1.5) * 150;
      if (z < -140 && x < 640 && x > 450) continue; // keep the fortress clear
      houses.push([x, z, 5 + r() * 6, 3 + r() * 3, 4 + r() * 5, pick(r, ['#e8a598', '#f2c46d', '#7fc8c0', '#e9d8a6', '#9fc5a8', '#f0e2c8', '#86b3c9', '#d98e73'])]);
    }
    const boxes = inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), houses, ([x, z, w, h, d]) => [x, h / 2, z, w, h, d, 0]);
    const tint = new THREE.Color(); houses.forEach((h, i) => boxes.setColorAt(i, tint.set(h[5])));
    inst(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4), M('#b3593b', { flatShading: true }), houses, ([x, z, w, h, d]) => [x, h + 0.9, z, w * 0.75, 1.8, d * 0.75, 0]);
    // the refinery south of Regla: tanks, stacks and a flare
    for (let i = 0; i < 7; i++) {
      const x = 640 + (i % 4) * 26, z = 470 + Math.floor(i / 4) * 30, rad = 9 + (i % 3) * 2;
      add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 12, 18), M(['#d8d3c4', '#c9c3b2', '#e0dccc'][i % 3])), { castShadow: true })).position.set(x, 6, z);
    }
    for (const [x, z, h] of [[600, 540, 46], [616, 548, 38]]) add(new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2, h, 10), M('#b6b0a2'))).position.set(x, h / 2, z);
    city.labels.push({ text: 'CASABLANCA', x: 480, z: -20, kind: 'poi' }, { text: 'REGLA', x: 520, z: 330, kind: 'poi' });
  }

  // ------------------------------------------------------------ the Almendares river
  {
    const half = RIVER.w / 2, z0 = SEAWALL_Z - 1.6, z1 = 845;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(RIVER.w, z1 - z0).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4f8f86', roughness: 0.25, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -0.6, polygonOffsetUnits: -0.6 }));
    water.position.set(RIVER.x, 0.012, (z0 + z1) / 2); add(water);
    // the roads that cross it become bridges
    const bridges = ROADS.filter(([ax, az, bx, bz]) => az === bz && ax < RIVER.x - half && bx > RIVER.x + half).map(([, z, , , w]) => ({ z, w }));
    const gaps = bridges.map(({ z, w }) => [z - w / 2 - 0.4, z + w / 2 + 0.4]).sort((a, b) => a[0] - b[0]);
    for (const side of [-1, 1]) {
      const x = RIVER.x + side * (half + 0.4);
      let from = z0;
      for (const [a, b] of [...gaps, [z1, z1]]) { if (a > from) solid(x - 0.4, from, x + 0.4, a, -0.4, 1.1, '#bdb6a4'); from = b; }
    }
    for (const { z, w } of bridges) {
      for (const side of [-1, 1]) solid(RIVER.x - half - 0.4, z + side * (w / 2 + 0.2) - 0.2, RIVER.x + half + 0.4, z + side * (w / 2 + 0.2) + 0.2, 0, 1.0, '#c9c2b0');
      for (const x of [-half + 3, 0, half - 3]) solid(RIVER.x + x - 0.6, z - w / 2, RIVER.x + x + 0.6, z + w / 2, -2, -0.1, '#8c8575', false);
    }
    // royal palms and trees along the banks
    const trees = [];
    for (let z = -200; z < 840; z += 16 + r() * 18) for (const side of [-1, 1]) {
      const x = RIVER.x + side * (half + 4 + r() * 7);
      if (gaps.some(([a, b]) => z > a - 8 && z < b + 8)) continue;
      trees.push([x, z, 0.9 + r() * 0.6]);
    }
    inst(new THREE.CylinderGeometry(0.16, 0.26, 3, 6).translate(0, 1.5, 0), M('#6b4f36'), trees, ([x, z, s]) => [x, 0, z, s, s, s, 0]);
    inst(new THREE.IcosahedronGeometry(2.1, 0).translate(0, 4.3, 0), M('#4f7a36', { flatShading: true }), trees, ([x, z, s]) => [x, 0, z, s, s, s, x]);
    for (const [x, z] of trees) grid.add({ x0: x - 0.3, z0: z - 0.3, x1: x + 0.3, z1: z + 0.3, h: 4, small: true });
    sign('RÍO ALMENDARES', RIVER.x, 7, -150, 12, 2.4, 0);
    city.labels.push({ text: 'RÍO ALMENDARES', x: RIVER.x, z: 90, kind: 'water' }, { text: 'MIRAMAR', x: -380, z: -130, kind: 'district' });
  }

  // ------------------------------------------------------------ Castillo de la Punta, where the Prado meets the sea
  {
    const x0 = 58, x1 = 98, z0 = -258, z1 = SEAWALL_Z - 1.6;
    solid(x0, z0, x1, z1, -1.5, 2.4, '#b8a67e');
    solid(x0 + 4, z0 + 4, x1 - 4, z1 - 3, 2.4, 6.4, '#c4b38a');
    for (const [x, z] of [[x0 + 2, z0 + 2], [x1 - 2, z0 + 2]]) {
      solid(x - 2.4, z - 2.4, x + 2.4, z + 2.4, 2.4, 9, '#b3a27a');
      add(Object.assign(new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.2, 4).rotateY(Math.PI / 4), M('#8a3d2a')), { castShadow: true })).position.set(x, 10, z);
    }
    for (let x = x0 + 6; x < x1 - 4; x += 3.4) solid(x, z1 - 3.4, x + 1.5, z1 - 3, 6.4, 7.4, '#c4b38a', false);
    solid(x0 + 12, z0 + 10, x0 + 16, z0 + 14, 6.4, 8, '#2f2f2c', false); // a cannon on the battery
    sign('CASTILLO DE LA PUNTA', (x0 + x1) / 2, 11, z1 - 0.6, 14, 2.4, 0);
    city.labels.push({ text: 'LA PUNTA', x: (x0 + x1) / 2, z: -246, kind: 'poi' });
  }

  // ------------------------------------------------------------ Colón cemetery and the University
  for (const b of city.blocks) {
    if (b.kind !== 'cemetery' && b.kind !== 'university') continue;
    // these are built in the block's own frame (origin at its centre, turned like its streets)
    const root = new THREE.Group(); root.position.set(b.cx, 0, b.cz); root.rotation.y = b.a; scene.add(root);
    const gridBox = (x0, z0, x1, z1, h, small = false) => { const [wx, wz] = toWorld(b, (x0 + x1) / 2, (z0 + z1) / 2); grid.add({ cx: wx, cz: wz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: b.a, h, small }); };
    const solid = (x0, z0, x1, z1, y0, y1, color, hit = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), M(color));
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; root.add(m);
      if (hit) gridBox(x0, z0, x1, z1, y1);
    };
    const sign = (text, x, y, z, w = 9, h = 2.2, ry = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tablet(512, Math.round(512 * h / w), '#1c1a16', '#efe3c6', text, 54), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.rotation.y = ry; root.add(m);
    };
    const add = (m) => { root.add(m); return m; };
    const inst = (geo, mat, list, place) => {
      const m = new THREE.InstancedMesh(geo, mat, list.length), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
      list.forEach((it, i) => { const [x, y, z, sx, sy, sz, ry] = place(it); m.setMatrixAt(i, M4.compose(V.set(x, y, z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry || 0), S.set(sx, sy, sz))); });
      m.castShadow = true; m.receiveShadow = true; root.add(m); return m;
    };
    const R = { x0: -b.hw + 2.6, z0: -b.hd + 2.6, x1: b.hw - 2.6, z1: b.hd - 2.6 }, cx = 0, cz = 0;    if (b.kind === 'cemetery') {
      const t = 0.8, h = 3.4, gate = 3.2;
      solid(R.x0, R.z0, cx - gate, R.z0 + t, 0, h, '#d9d2bf'); solid(cx + gate, R.z0, R.x1, R.z0 + t, 0, h, '#d9d2bf');
      solid(R.x0, R.z1 - t, R.x1, R.z1, 0, h, '#d9d2bf'); solid(R.x0, R.z0, R.x0 + t, R.z1, 0, h, '#d9d2bf'); solid(R.x1 - t, R.z0, R.x1, R.z1, 0, h, '#d9d2bf');
      solid(cx - gate - 1, R.z0 - 0.2, cx - gate + 0.4, R.z0 + 1, 0, 6, '#efe9d8'); solid(cx + gate - 0.4, R.z0 - 0.2, cx + gate + 1, R.z0 + 1, 0, 6, '#efe9d8');
      solid(cx - gate, R.z0, cx + gate, R.z0 + 0.8, 5, 6.4, '#efe9d8', false);
      sign('NECRÓPOLIS DE COLÓN', cx, 7.6, R.z0 - 0.3, 9, 1.6, 0);
      // chapel with a dome in the middle, tombs in rows, cypresses
      solid(cx - 4, cz - 4, cx + 4, cz + 4, 0, 5, '#e8e1cf');
      add(Object.assign(new THREE.Mesh(new THREE.SphereGeometry(3.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M('#cfc8b4')), { castShadow: true })).position.set(cx, 5, cz);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.4, 6), M('#e8e1cf'))).position.set(cx, 9.4, cz);
      const tombs = [];
      for (let x = R.x0 + 3; x < R.x1 - 3; x += 4.4) for (let z = R.z0 + 7; z < R.z1 - 3; z += 4.8) {
        if (Math.abs(x - cx) < 6 && Math.abs(z - cz) < 7) continue; // the chapel and its paths
        if (Math.abs(x - cx) < 1.6) continue;
        tombs.push([x, z, 0.9 + r() * 0.5, 1.2 + r() * 0.6]);
        gridBox(x - 0.7, z - 1.2, x + 0.7, z + 1.2, 1.6, true);
      }
      inst(new THREE.BoxGeometry(1.2, 1, 2.2), M('#e6e0d0'), tombs, ([x, z, h]) => [x, h / 2, z, 1, h, 1, 0]);
      inst(new THREE.BoxGeometry(0.2, 1.6, 0.2), M('#d9d3c2'), tombs, ([x, z, h, c]) => [x, h + 0.7, z - 0.9, 1, c, 1, 0]);
      inst(new THREE.BoxGeometry(0.9, 0.2, 0.2), M('#d9d3c2'), tombs, ([x, z, h, c]) => [x, h + 0.9 + c * 0.35, z - 0.9, 1, 1, 1, 0]);
      const cypress = [];
      for (let z = R.z0 + 4; z < R.z1 - 2; z += 7) for (const x of [R.x0 + 2, R.x1 - 2]) cypress.push([x, z]);
      inst(new THREE.ConeGeometry(0.9, 6, 7).translate(0, 3, 0), M('#2f5a34', { flatShading: true }), cypress, ([x, z]) => [x, 0, z, 1, 1, 1, 0]);
      const [gx, gz] = toWorld(b, cx, cz + 14), [px, pz] = toWorld(b, cx, cz);
      city.labels.push({ text: 'COLÓN CEMETERY', x: gx, z: gz, kind: 'poi' });
      city.pois = [...(city.pois || []), { x: px, z: pz, icon: 'grave' }];
    }
    if (b.kind === 'university') {
      const z0s = R.z0 + 18; // the great stairway runs south from the portico to the lawn
      solid(R.x0 + 4, R.z0 + 2, R.x1 - 4, R.z0 + 17, 0, 15, '#e9e2cd');
      solid(R.x0 + 2, R.z0 + 17, R.x0 + 11, R.z0 + 28, 0, 11, '#e3dcc6'); solid(R.x1 - 11, R.z0 + 17, R.x1 - 2, R.z0 + 28, 0, 11, '#e3dcc6');
      for (let i = 0; i < 6; i++) solid(cx - 8, z0s + i * 1.8, cx + 8, z0s + (i + 1) * 1.8, 0, (6 - i) * 0.3, '#d8d1bd');
      for (let i = 0; i < 7; i++) { const x = cx - 7.2 + i * 2.4; solid(x - 0.4, R.z0 + 17.2, x + 0.4, R.z0 + 18, 0, 11, '#f2eee2'); } // the portico
      solid(cx - 8.2, R.z0 + 17, cx + 8.2, R.z0 + 19, 11, 12.2, '#e9e2cd', false);
      add(Object.assign(new THREE.Mesh(new THREE.SphereGeometry(5, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), M('#c9c3b0')), { castShadow: true })).position.set(cx, 18, R.z0 + 9);
      add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 3, 16), M('#e9e2cd')), { castShadow: true })).position.set(cx, 16.5, R.z0 + 9);
      sign('UNIVERSIDAD DE LA HABANA', cx, 13.6, R.z0 + 19.1, 12, 1.5, 0);
      add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 3, 8), M('#8a7f60')), { castShadow: true })).position.set(cx, 3.3, z0s + 1); // Alma Mater
      const [ux, uz] = toWorld(b, cx, cz); city.labels.push({ text: 'UNIVERSIDAD', x: ux, z: uz, kind: 'poi' });
    }
  }

  // ------------------------------------------------------------ names of the avenues and the bay
  city.labels.push(
    { text: 'LA RAMPA · CALLE 23', x: -134, z: -150, kind: 'street' }, { text: 'AV. DE LOS PRESIDENTES', x: -180, z: -119, kind: 'street' },
    { text: 'LÍNEA', x: -238, z: -50, kind: 'street' }, { text: 'CALZADA DE INFANTA', x: -82, z: 100, kind: 'street' },
    { text: 'AV. CARLOS III', x: -10, z: 62, kind: 'street' }, { text: 'PASEO', x: -186, z: -15, kind: 'street' }, { text: 'CALZADA DEL CERRO', x: 125, z: 130, kind: 'street' }, { text: 'AV. DE AYESTARÁN', x: -6, z: 178, kind: 'street' }, { text: 'AV. DEL PUERTO', x: 284, z: -60, kind: 'street' },
    { text: 'BAHÍA DE LA HABANA', x: 470, z: 480, kind: 'water' },
  );
  const old = city.labels.findIndex((l) => l.text === 'HARBOUR'); if (old >= 0) city.labels.splice(old, 1);

  // what the big map draws below the blocks: the far shore, the river and the sea
  city.extras = {
    paint(g, X, Z, MS) {
      g.fillStyle = '#c9c9a0'; g.beginPath();
      FAR_SHORE.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(60,45,30,.55)'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#b3b383'; for (const [x, z, rx, rz] of [[520, -120, 85, 90], [610, -40, 120, 130]]) { g.beginPath(); g.ellipse(X(x), Z(z), rx * MS, rz * MS, 0, 0, 7); g.fill(); }
      g.fillStyle = '#7fb0ac'; g.fillRect(X(RIVER.x - RIVER.w / 2 - 1), Z(SEAWALL_Z), (RIVER.w + 2) * MS, (845 - SEAWALL_Z) * MS);
      g.strokeStyle = 'rgba(60,45,30,.5)'; g.lineWidth = 2; g.strokeRect(X(RIVER.x - RIVER.w / 2 - 1), Z(SEAWALL_Z), (RIVER.w + 2) * MS, (845 - SEAWALL_Z) * MS);
      g.fillStyle = '#7fb0ac'; g.fillRect(X(RIVER.x - RIVER.w / 2), Z(SEAWALL_Z), RIVER.w * MS, (845 - SEAWALL_Z) * MS);
      g.fillStyle = '#b9a986'; g.fillRect(X(58), Z(-258), 40 * MS, 22 * MS); // La Punta
      g.fillStyle = '#f6eed8';
      for (const [ax, az, bx, bz, w] of ROADS) if (ax < RIVER.x - 12 && bx > RIVER.x + 12 && az === bz) g.fillRect(X(RIVER.x - 14), Z(az - w / 2), 28 * MS, w * MS); // bridges
    },
  };
  return city.extras;
}
