// The landmarks of the 1972 map: low-poly models merged into one mesh each, set on the ground (the same kit as landmarks.js on the old
// island). The airport on the levelled field north-east of the city, El Morro and its lighthouse on the headland, the radio mast on top
// of Monte Verde, the monument in the Plaza Central, the cathedral, the harbour's piers, cranes and freighters, and the bridge over the
// valley at the head of the bay. Nothing is put on a road or a house: a landmark looks for clear dry ground near its spot.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ground } from './ground.js';
import { AIRPORTS } from './nmdata.js';

const COL = { stone: '#b9ad94', sand: '#e3d9bd', white: '#f1eee6', cream: '#eadfbf', yellow: '#e2c25f', red: '#c8102e', brick: '#a0523a', tile: '#b3593b',
  green: '#4f7a3a', dark: '#3a3a38', blue: '#2f6fa0', grey: '#9a9a94', wood: '#7a5a38', brown: '#6b4a2e', asphalt: '#3e3e3b', taxi: '#4b4b47',
  apron: '#8e8d86', orange: '#e2671c', concrete: '#c4bcab', rust: '#8a4a32', hull: '#2e3b44', black: '#1e1e1e' };
const tint = (g, hex) => { const c = new THREE.Color(COL[hex] || hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
const MAT = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide });

/**
 * `lines`: the road lines ({pts, hw}); `spots`: { morro, radio, plaza, catedral, docks: [x0, x1], airport: {cx, cz, ang, len}, bridge: {A, B, y0, y1, hw},
 * beach } in game metres. Returns { decks } (the piers and the bridge, for the ground under a car) and fills AIRPORTS for the map.
 */
export function buildLandmarks(scene, grid, lines, spots) {
  // ---- what must stay clear: road centre lines (points every ~6 m with their half-width), in 64 m cells
  const CELL = 64, cl = new Map();
  const addPt = (x, z, hw) => { const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; let a = cl.get(k); if (!a) cl.set(k, (a = [])); a.push(x, z, hw); };
  for (const l of lines) for (let i = 0; i < l.pts.length; i += 2) addPt(l.pts[i][0], l.pts[i][1], l.hw + 3);
  const found = [];
  const clear = (x, z, a, hw, hd, own = null, margin = 4) => {
    const c = Math.cos(a), s = Math.sin(a), ex = hw * Math.abs(c) + hd * Math.abs(s), ez = hw * Math.abs(s) + hd * Math.abs(c), R = 16;
    for (let cx = Math.floor((x - ex - R) / CELL); cx <= Math.floor((x + ex + R) / CELL); cx++)
      for (let cz = Math.floor((z - ez - R) / CELL); cz <= Math.floor((z + ez + R) / CELL); cz++) {
        const L = cl.get(`${cx},${cz}`); if (!L) continue;
        for (let i = 0; i < L.length; i += 3) {
          const dx = L[i] - x, dz = L[i + 1] - z, lx = dx * c - dz * s, lz = dx * s + dz * c, m = L[i + 2] + margin;
          if (Math.abs(lx) < hw + m && Math.abs(lz) < hd + m) return false;
        }
      }
    for (const b of grid.query(x - ex, z - ez, x + ex, z + ez, found)) if (b.lm === undefined || b.lm !== own) return false;
    for (const [px, pz] of [[0, 0], [hw, hd], [hw, -hd], [-hw, hd], [-hw, -hd]]) { const wx = x + px * c + pz * s, wz = z - px * s + pz * c; if (ground.y(wx, wz) < 0.8 || ground.blocked(wx, wz)) return false; }
    return true;
  };
  let LM = 100;
  const placed = [];
  const place = (x, z, ry, fn, { solid = true, exact = false, clip = false, r: fr = 30, d: fd = fr, y: fy = null } = {}) => {
    let ok = exact;
    if (!exact) for (let r = 0; !ok && r <= 300; r += 10) for (let a = 0; a < (r ? Math.max(8, Math.round(r / 8)) : 1) && !ok; a++) {
      const t = (a / Math.max(8, Math.round(r / 8))) * Math.PI * 2, px = x + Math.cos(t) * r, pz = z + Math.sin(t) * r;
      if (clear(px, pz, ry, fr, fd, null, 2)) { x = px; z = pz; ok = true; }
    }
    if (!ok) clip = true;
    // on a slope it stands on its lowest corner's height and a plinth fills in under it
    let y = fy;
    if (y === null) { y = Infinity; for (const [px, pz] of [[0, 0], [fr, fd], [fr, -fd], [-fr, fd], [-fr, -fd]]) { const c = Math.cos(ry), s = Math.sin(ry); y = Math.min(y, ground.y(x + px * c + pz * s, z - px * s + pz * c)); } }
    const parts = [], c = Math.cos(ry), s = Math.sin(ry), id = ++LM;
    const keep = (w, d, px, pz, rot) => m0.free || !clip || clear(x + px * c + pz * s, z - px * s + pz * c, ry + rot, w / 2, d / 2, id, 3);
    const m0 = {
      free: false,
      box: (w, h, d, px, py, pz, col, rot = 0, hit = false) => {
        if (!keep(w, d, px, pz, rot)) return false;
        parts.push(tint(new THREE.BoxGeometry(w, h, d).rotateY(rot).translate(px, py + h / 2, pz), col));
        if (hit && solid) { const wx = x + px * c + pz * s, wz = z - px * s + pz * c; grid.add({ cx: wx, cz: wz, hx: w / 2, hz: d / 2, a: ry + rot, h: y + py + h + 2, lm: id }); }
        return true;
      },
      cyl: (r0, r1, h, px, py, pz, col, seg = 14, open = false, hit = false) => {
        const R = Math.max(r0, r1); if (!keep(R * 2, R * 2, px, pz, 0)) return false;
        parts.push(tint(new THREE.CylinderGeometry(r0, r1, h, seg, 1, open).translate(px, py + h / 2, pz), col));
        if (hit && solid) { const wx = x + px * c + pz * s, wz = z - px * s + pz * c; grid.add({ cx: wx, cz: wz, hx: R * 0.9, hz: R * 0.9, a: 0, h: y + py + h, lm: id }); }
        return true;
      },
      cone: (r, h, px, py, pz, col, seg = 4, rot = Math.PI / 4) => keep(r * 2, r * 2, px, pz, 0) && !!parts.push(tint(new THREE.ConeGeometry(r, h, seg).rotateY(rot).translate(px, py + h / 2, pz), col)),
      dome: (r, px, py, pz, col) => keep(r * 2, r * 2, px, pz, 0) && !!parts.push(tint(new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(px, py, pz), col)),
      ball: (r, px, py, pz, col, sy = 1) => keep(r * 2, r * 2, px, pz, 0) && !!parts.push(tint(new THREE.IcosahedronGeometry(r, 1).scale(1, sy, 1).translate(px, py + r * sy, pz), col)),
    };
    fn(m0, { x, z, y, clear: (px, pz, w, d, rot = 0) => clear(x + px * c + pz * s, z - px * s + pz * c, ry + rot, w / 2, d / 2, id, 3) });
    if (!parts.length) return null;
    const m = new THREE.Mesh(mergeGeometries(parts), MAT());
    m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m);
    const at = { x, z, y }; placed.push(at); return at;
  };
  const ring = (n, r, f) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; f(Math.cos(a) * r, Math.sin(a) * r, a, i); } };
  const decks = [], helipads = [], airportVehicles = [];   // helipads: where the three helicopters of the airport stand (aircraft.js flies them)

  // ---- El Morro: the stepped fortress on its point and the lighthouse
  if (spots.morro) place(...spots.morro, 0.5, (m) => {
    m.box(56, 10, 40, 0, -3.5, 0, '#b59f7a', 0, true); m.box(40, 5, 28, 0, 6.5, 0, '#a99971', 0, true); m.box(30, 3, 4, 0, 6.5, -22, '#b59f7a');
    for (const [x, z] of [[-28, -20], [28, -20], [-28, 20], [28, 20]]) { m.box(8, 12, 8, x, -3.5, z, '#b3a27a', Math.PI / 4); m.box(9, 1, 9, x, 8.5, z, '#a99971', Math.PI / 4); }
    m.cyl(2.2, 2.8, 24, 14, 11.5, 0, '#e9e1cf', 12, false, true); m.cyl(2.4, 2.4, 3, 14, 35.5, 0, '#2b2b2b', 12); m.cone(2.6, 2, 14, 38.5, 0, '#8a3d2a', 12, 0);
  }, { r: 34, d: 26 });

  // ---- the radio mast on the top of Monte Verde: red and white, a hut at its foot
  if (spots.radio) place(...spots.radio, 0.3, (m) => {
    m.box(6, 2, 6, 0, -1.5, 0, 'concrete', 0, true);
    for (let i = 0; i < 10; i++) m.box(3.4 - i * 0.28, 8, 3.4 - i * 0.28, 0, i * 8, 0, i % 2 ? 'red' : 'white', 0, i === 0);
    m.cyl(0.15, 0.15, 6, 0, 80, 0, 'grey', 5); m.ball(0.5, 0, 85.5, 0, 'red');
    m.box(12, 4, 8, 12, -1, 8, 'cream', 0, true); m.box(13, 0.6, 9, 12, 3, 8, 'tile');
  }, { r: 12, d: 10 });

  // ---- the monument in the middle of the Plaza Central: an obelisk on a stepped base, a star on top
  if (spots.plaza) place(...spots.plaza, 0, (m) => {
    m.box(16, 1, 16, 0, -0.6, 0, 'stone', 0, true); m.box(11, 1, 11, 0, 0.4, 0, 'stone'); m.box(7, 2, 7, 0, 1.4, 0, 'cream', 0, true);
    m.cyl(1.4, 2.2, 22, 0, 3.4, 0, 'white', 4, false, true); m.cone(1.6, 3, 0, 25.4, 0, 'white', 4); m.ball(0.9, 0, 28.2, 0, 'yellow');
    for (const [x, z] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) m.box(1, 1.6, 1, x, 0.4, z, 'dark');
  }, { r: 8, exact: true, solid: true });

  // ---- the cathedral: a baroque front with two towers of unequal height, the nave behind it, a dome over the crossing
  if (spots.catedral) place(...spots.catedral[0], spots.catedral[1], (m) => {
    m.box(16, 3, 40, 0, -2.5, 0, 'stone', 0, true);
    m.box(16, 14, 40, 0, 0, 0, '#d8c9a4', 0, true); m.box(17, 1.4, 41, 0, 14, 0, '#b8a27a');
    m.cone(12, 5, 0, 15.4, 0, 'tile', 4, 0); m.cyl(5, 5, 6, 0, 15, 6, '#d8c9a4', 12); m.dome(5, 0, 21, 6, '#b8a27a');
    m.box(22, 18, 4, 0, 0, -21, '#d8c9a4', 0, true); m.cone(4, 3, 0, 18, -21, '#d8c9a4', 3, Math.PI / 2);
    for (const [x, h] of [[-11, 26], [11, 22]]) { m.box(6, h, 6, x, 0, -21, '#d2c29b', 0, true); m.box(6.6, 1, 6.6, x, h, -21, '#b8a27a'); m.cone(3.6, 4, x, h + 1, -21, '#b8a27a', 8, 0); }
    m.box(4, 6, 0.4, 0, 0, -23.2, '#4a3426');
  }, { r: 14, d: 25 });

  // ---- the airport: a runway on its levelled ground, the taxiway and apron, the terminal and tower, hangars, airliners
  if (spots.airport) {
    const { cx, cz, ang, len } = spots.airport, L = len, W = 45, ry = -ang;
    AIRPORTS.push({ id: 'havana', name: 'AEROPUERTO JOSÉ MARTÍ', c: [cx / 1000, cz / 1000], len: L / 1000, w: W, a: ang, kind: 'intl' });
    const plane = (m, px, pz, rot, sc = 1, col = 'white', tail = 'red') => {
      const c = Math.cos(rot), s = Math.sin(rot), P = (u, v) => [px + u * c + v * s, pz - u * s + v * c];
      m.box(30 * sc, 3.6 * sc, 3.6 * sc, ...[P(0, 0)].flatMap(([a, b]) => [a, 1.4 * sc, b]), col, rot);
      m.box(7 * sc, 0.5 * sc, 30 * sc, ...[P(1 * sc, 0)].flatMap(([a, b]) => [a, 2.6 * sc, b]), col, rot);
      m.box(3.5 * sc, 0.4 * sc, 11 * sc, ...[P(-13 * sc, 0)].flatMap(([a, b]) => [a, 4 * sc, b]), col, rot);
      m.box(4 * sc, 5.5 * sc, 0.5 * sc, ...[P(-13.5 * sc, 0)].flatMap(([a, b]) => [a, 4.4 * sc, b]), tail, rot);
    };
    const hangar = (m, px, pz, w, d, h) => { if (m.box(w, h, d, px, 0, pz, 'grey', 0, true)) { m.box(w + 1, h * 0.28, d * 0.7, px, h, pz, 'grey'); m.box(w + 0.6, h * 0.14, d * 0.36, px, h * 1.28, pz, 'grey'); } };
    const sock = (m, px, pz) => { m.cyl(0.12, 0.12, 7, px, 0, pz, 'grey', 5); m.box(3.2, 0.9, 0.9, px + 1.6, 6.2, pz, 'orange'); };
    place(cx, cz, ry, (m, at) => {
      m.free = true;
      m.box(L, 0.22, W, 0, 0.03, 0, 'asphalt');
      for (let x = -L / 2 + 70; x < L / 2 - 70; x += 50) m.box(24, 0.24, 1, x, 0.03, 0, 'white');
      for (const e of [-1, 1]) { m.box(L - 4, 0.24, 0.7, 0, 0.03, e * (W / 2 - 1.4), 'white'); for (let k = 0; k < 10; k++) if (k !== 4 && k !== 5) m.box(20, 0.24, W / 24, e * (L / 2 - 16), 0.03, -W / 2 + (W * (k + 0.5)) / 10, 'white'); m.box(4, 0.24, W - 4, e * (L / 2 - 34), 0.03, 0, 'white'); }
      m.free = false;
      const room = (sd) => { let n = 0; for (let x = -L / 2 + 40; x <= L / 2 - 40; x += 40) for (let v = W / 2 + 20; v < W / 2 + 180; v += 30) n += at.clear(x, sd * v, 30, 24) ? 1 : 0; return n; };
      const S = room(-1) >= room(1) ? -1 : 1, Z = (v) => S * v;
      const tz = W / 2 + 40, ap = 70, az = tz + 9 + ap / 2 + 4;
      m.box(L * 0.82, 0.2, 18, 0, 0.02, Z(tz), 'taxi');
      for (const x of [-L * 0.39, 0, L * 0.39]) m.box(16, 0.2, tz - W / 2, x, 0.02, Z((tz + W / 2) / 2), 'taxi');
      const aw = 340, tw = 150, tzc = az + ap / 2 + 18;
      for (let x = -aw / 2 + 20; x < aw / 2; x += 40) for (let v = -ap / 2 + 17.5; v < ap / 2; v += 35) m.box(40, 0.2, 35, 60 + x, 0.02, Z(az + v), 'apron');
      if (m.box(tw, 12, 30, 60, 0, Z(tzc), 'white', 0, true)) { m.box(tw + 2, 2, 32, 60, 12, Z(tzc), 'blue'); m.box(tw * 0.4, 6, 14, 60, 0, Z(tzc - 21), 'white'); m.box(tw - 10, 0.6, 3, 60, 4, Z(tzc - 16), 'blue'); }
      if (m.cyl(3.6, 4.4, 36, 60 - aw / 2 - 30, 0, Z(tzc), 'white', 10, false, true)) { m.box(10, 5, 10, 60 - aw / 2 - 30, 36, Z(tzc), 'blue'); m.box(11, 0.8, 11, 60 - aw / 2 - 30, 41, Z(tzc), 'white'); }
      for (let i = 0; i < 4; i++) plane(m, 60 - aw / 2 + 50 + i * 75, Z(az - 6), S * Math.PI / 2, 1, 'white', i % 2 ? 'blue' : 'red');
      hangar(m, -L * 0.3, Z(az + 8), 64, 46, 16); hangar(m, -L * 0.3 - 80, Z(az + 8), 64, 46, 16);
      sock(m, L / 2 - 60, Z(W / 2 + 22));
      // three helicopter pads on the far strip of the apron, behind the airliners: a grey disc with a yellow H
      m.free = true;
      for (const px of [-60, 15, 90]) {
        const pz = Z(az + 24);
        m.cyl(8.5, 8.5, 0.26, px, 0.0, pz, 'grey', 28);
        m.box(1.2, 0.3, 6.4, px - 1.9, 0.02, pz, 'yellow'); m.box(1.2, 0.3, 6.4, px + 1.9, 0.02, pz, 'yellow'); m.box(4.6, 0.3, 1.2, px, 0.02, pz, 'yellow');
        const wx = at.x + px * Math.cos(ry) + pz * Math.sin(ry), wz = at.z - px * Math.sin(ry) + pz * Math.cos(ry);
        helipads.push({ x: wx, z: wz, y: ground.y(wx, wz) + 0.26, heading: ry + Math.PI / 2 });
      }
      // the army's vehicles on the same strip of the apron, beside the pads: an AMX-30 tank and a Kaiser Jeep M715 to take (src/main.js parks them)
      for (const [px, model] of [[150, 'tank'], [192, 'jeep']]) {
        const pz = Z(az + 24), wx = at.x + px * Math.cos(ry) + pz * Math.sin(ry), wz = at.z - px * Math.sin(ry) + pz * Math.cos(ry);
        airportVehicles.push({ model, x: wx, z: wz, heading: ry + Math.PI / 2 });
      }
      m.free = false;
    }, { exact: true, clip: true, r: L / 2, d: W / 2 });
  }

  // ---- the beach: umbrellas in rows on the sand
  if (spots.beach) for (const [bx, bz] of spots.beach) place(bx, bz, 0, (m) => {
    for (let i = 0; i < 12; i++) { const x = -30 + (i % 6) * 12, z = Math.floor(i / 6) * 10; m.cyl(0.08, 0.08, 2.4, x, 0, z, 'grey', 5); m.cone(1.8, 0.7, x, 2.2, z, i % 2 ? 'red' : 'white', 8, 0); }
  }, { solid: false, r: 32, d: 8 });

  // ---- the harbour: piers out from the shore with cranes on them, freighters moored alongside, the ferry terminal at the root of one
  if (spots.docks) {
    const mat = MAT(), parts = [], add = (g, col) => parts.push(tint(g, col));
    const boxAt = (w, h, d, x, y, z, col, ry = 0) => add(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y + h / 2, z), col);
    let k = 0;
    for (const [x, zs] of spots.docks) {
      // the shore: going south from the industrial quarter, the first point that is water
      let z = zs; while (z < zs + 260 && ground.y(x, z) > 0.2) z += 2;
      if (z >= zs + 260) continue;
      const root = z - 14, len = 120, y = Math.max(1.4, ground.y(x, root) + 0.05), cz = root + len / 2;
      boxAt(18, y + 3, len, x, -3, cz, 'concrete');                                         // the pier, standing in the water
      for (let p = root + 6; p < root + len; p += 12) for (const e of [-8, 8]) boxAt(1, 3, 1, x + e, -3, p, 'dark');
      decks.push({ pad: true, cx: x, cz, hx: 9, hz: len / 2, y: y + 0.02 });
      grid.add({ x0: x - 9.6, z0: root + 10, x1: x - 9, z1: root + len, h: y + 1, small: true }); // kerbs along its edges: nobody drives off
      grid.add({ x0: x + 9, z0: root + 10, x1: x + 9.6, z1: root + len, h: y + 1, small: true });
      boxAt(1.2, 0.8, len - 10, x - 9.3, y, cz + 5, 'concrete'); boxAt(1.2, 0.8, len - 10, x + 9.3, y, cz + 5, 'concrete');
      // a crane: legs astride the quay, the cab and the jib out over the water
      const cy = root + len * 0.55, side = k % 2 ? 1 : -1;
      for (const [dx, dz] of [[-6, -4], [6, -4], [-6, 4], [6, 4]]) boxAt(0.8, 14, 0.8, x + dx, y, cy + dz, 'orange');
      boxAt(14, 4, 10, x, y + 14, cy, 'orange'); boxAt(30, 1.4, 1.6, x + side * 18, y + 17, cy, 'orange'); boxAt(4, 3, 4, x - side * 4, y + 18, cy, 'yellow');
      for (const [dx, dz] of [[-6, -4], [6, -4], [-6, 4], [6, 4]]) grid.add({ x0: x + dx - 0.5, z0: cy + dz - 0.5, x1: x + dx + 0.5, z1: cy + dz + 0.5, h: y + 14, small: true });
      // a freighter alongside: hull, the deck house aft, masts and derricks
      const sx = x + side * 24, sz = root + len * 0.5, sl = 90;
      boxAt(16, 9, sl, sx, -4, sz, k % 2 ? 'hull' : 'rust'); boxAt(16.4, 0.6, sl + 0.4, sx, 4.4, sz, 'white');
      add(new THREE.ConeGeometry(8, 14, 4).rotateY(Math.PI / 4).scale(1, 1, 1).rotateX(Math.PI / 2).translate(sx, 0.5, sz - sl / 2 - 6), k % 2 ? 'hull' : 'rust');
      boxAt(14, 10, 16, sx, 5, sz + sl / 2 - 12, 'white'); boxAt(4, 6, 4, sx, 15, sz + sl / 2 - 14, 'black');
      for (const dz of [-24, 0, 22]) { boxAt(0.6, 14, 0.6, sx, 5, sz + dz, 'dark'); boxAt(0.4, 0.4, 12, sx, 17, sz + dz - 6, 'dark'); }
      grid.add({ x0: sx - 8, z0: sz - sl / 2 - 8, x1: sx + 8, z1: sz + sl / 2, h: 16 });
      k++;
    }
    if (parts.length) { const m = new THREE.Mesh(mergeGeometries(parts), mat); m.castShadow = m.receiveShadow = true; m.name = 'docks'; scene.add(m); }
  }

  // ---- the bridge over the valley at the head of the bay: a concrete deck on piers, parapets with a post at each end (the asphalt is the road's).
  // The structure begins past each end's junction (s0, s1 metres in: nmworld.js looked for where its parapets clear every other road, and built the
  // ground up to the deck there), so no parapet stands across a street.
  if (spots.bridge) {
    const { A, B, y0, y1, hw } = spots.bridge, ex = B[0] - A[0], ez = B[1] - A[1], L = Math.hypot(ex, ez), ux = ex / L, uz = ez / L, nx = -uz, nz = ux;
    const parts = [], add = (g, col) => parts.push(tint(g, col)), ang = Math.atan2(ux, uz);
    const yAt = (t) => y0 + (y1 - y0) * t;
    const T0 = (spots.bridge.s0 ?? 0) / L, T1 = 1 - (spots.bridge.s1 ?? 0) / L, span = T1 - T0;
    const n = Math.max(1, Math.ceil((span * L) / 12));
    for (let i = 0; i < n; i++) { // the deck in pieces, each following the slope from end to end
      const t0 = T0 + (span * i) / n, t1 = T0 + (span * (i + 1)) / n, tm = (t0 + t1) / 2, x = A[0] + ex * tm, z = A[1] + ez * tm, y = yAt(tm), len = (t1 - t0) * L;
      add(new THREE.BoxGeometry(hw * 2 + 3, 1.6, len + 0.05).rotateY(ang).translate(x, y - 0.8, z), 'concrete');
      for (const e of [-1, 1]) add(new THREE.BoxGeometry(0.5, 1.1, len + 0.05).rotateY(ang).translate(x + nx * e * (hw + 1.2), y + 0.5, z + nz * e * (hw + 1.2)), 'concrete');
    }
    for (const [t, sg] of [[T0, 1], [T1, -1]]) for (const e of [-1, 1]) { // a post capping each parapet's end
      const x = A[0] + ex * t + ux * sg * 0.45 + nx * e * (hw + 1.2), z = A[1] + ez * t + uz * sg * 0.45 + nz * e * (hw + 1.2);
      add(new THREE.BoxGeometry(0.95, 1.5, 0.95).rotateY(ang).translate(x, yAt(t) + 0.75, z), 'concrete');
      add(new THREE.BoxGeometry(1.15, 0.16, 1.15).rotateY(ang).translate(x, yAt(t) + 1.58, z), 'concrete');
    }
    for (let t = T0 + 40 / L; t < T1 - 14 / L; t += 40 / L) { // piers down to the valley floor
      const x = A[0] + ex * t, z = A[1] + ez * t, top = yAt(t) - 1.6, g = ground.y(x, z) - 1;
      if (top - g < 1) continue;
      for (const e of [-1, 1]) add(new THREE.BoxGeometry(2.4, top - g, 2.4).translate(x + nx * e * (hw - 3), g + (top - g) / 2, z + nz * e * (hw - 3)), 'concrete');
      add(new THREE.BoxGeometry(2, 1.6, hw * 2).rotateY(ang + Math.PI / 2).translate(x, top - 0.8, z), 'concrete');
      // (no collision box for the piers: the game's collision is flat, so a box under the deck, in the lanes, blocked the cars crossing on top of it; nothing can be under
      // the deck anyway, the ground there is the deck itself)
    }
    // the parapets are solid for cars on the deck: boxes along both edges
    for (let t = T0; t < T1 - 1e-6; t += 6 / L) for (const e of [-1, 1]) {
      const step = Math.min(6 / L, T1 - t), x = A[0] + ex * (t + step / 2) + nx * e * (hw + 1.2), z = A[1] + ez * (t + step / 2) + nz * e * (hw + 1.2);
      grid.add({ cx: x, cz: z, hx: 0.3, hz: (step * L) / 2 + 0.1, a: ang, h: yAt(t) + 1.1, small: true }); // (a box's local z runs along (sin a, cos a))
    }
    const m = new THREE.Mesh(mergeGeometries(parts), MAT()); m.castShadow = m.receiveShadow = true; m.name = 'bridge'; scene.add(m);
    // (pts: the carriageway, A to B; span: the structure's own stretch, where the maps draw the parapet lines)
    decks.push({ line: true, A, B, y0, y1, hw: hw + 1, x0: Math.min(A[0], B[0]) - hw - 2, x1: Math.max(A[0], B[0]) + hw + 2, z0: Math.min(A[1], B[1]) - hw - 2, z1: Math.max(A[1], B[1]) + hw + 2, pts: [A, B], hs: [y0, y1],
      span: [[A[0] + ex * T0, A[1] + ez * T0], [A[0] + ex * T1, A[1] + ez * T1]] });
  }
  return { decks, placed, helipads, airportVehicles };
}
