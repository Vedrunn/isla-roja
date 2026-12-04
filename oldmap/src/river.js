// The Río Almendares between Vedado and Miramar (world.js draws its line, island.js carves its bed under the sea's level, so the
// island's water shows in it): stone quays with a parapet along both banks, and the bridges that carry the avenues across, each a
// deck with balustrades and piers in the water (the asphalt on top is the street's own, roads.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RIVER, RIVER_W, BRIDGES, onBridge, offsetLine } from './world.js';

const tint = (g, hex) => {
  g = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};

export function buildRiver(scene, grid, city) {
  const parts = [];
  /** A box from (ax, az) to (bx, bz), `w` wide, centred `off` metres to the right of that line. */
  const laid = (ax, az, bx, bz, w, y0, y1, color, off = 0, hit = true) => {
    const len = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / len, dz = (bz - az) / len, a = Math.atan2(dx, dz);
    const cx = (ax + bx) / 2 - dz * off, cz = (az + bz) / 2 + dx * off;
    parts.push(tint(new THREE.BoxGeometry(w, y1 - y0, len).rotateY(a).translate(cx, (y0 + y1) / 2, cz), color));
    if (hit) grid.add({ cx, cz, hx: w / 2, hz: len / 2, a, h: y1 });
  };
  const nearBridge = (x, z, m) => BRIDGES.some((b) => { const dx = x - b.cx, dz = z - b.cz, l = dx * b.dx + dz * b.dz, s = -dx * b.dz + dz * b.dx; return Math.abs(l) <= b.hl + m && Math.abs(s) <= b.hw + m; });

  // the quays: a stone wall down to the river bed on each bank, its parapet waist high; a gap where a bridge lands
  const half = RIVER_W / 2;
  for (const side of [-1, 1]) {
    const bank = offsetLine(RIVER, side * (half + 0.6));
    for (let i = 0; i < bank.length - 1; i++) {
      const [ax, az] = bank[i], [bx, bz] = bank[i + 1];
      if (az < -85) continue;                              // out where the river meets the sea, past the sea wall
      if (nearBridge((ax + bx) / 2, (az + bz) / 2, 2)) continue;
      const len = Math.hypot(bx - ax, bz - az) || 1, ex = ((bx - ax) / len) * 0.15, ez = ((bz - az) / len) * 0.15;
      laid(ax - ex, az - ez, bx + ex, bz + ez, 1.2, -3.6, 0.85, '#c9bd9f', 0, true);
      laid(ax - ex, az - ez, bx + ex, bz + ez, 1.45, 0.85, 0.98, '#ddd3bb', 0, false); // the coping
    }
    // the quayside behind the wall: worn stone, level with the street (it covers where the land's coarse grid dips to the river)
    const walk = offsetLine(RIVER, side * (half + 4.4));
    for (let i = 0; i < walk.length - 1; i++) {
      const [ax, az] = walk[i], [bx, bz] = walk[i + 1];
      if (az < -85 || nearBridge((ax + bx) / 2, (az + bz) / 2, 1)) continue;
      const len = Math.hypot(bx - ax, bz - az) || 1, ex = ((bx - ax) / len) * 0.4, ez = ((bz - az) / len) * 0.4;
      laid(ax - ex, az - ez, bx + ex, bz + ez, 6.4, -1.2, -0.015, '#bdb296', 0, false);
    }
  }

  // the bridges: a deck under the street, a balustrade along each side, piers standing in the water
  for (const b of BRIDGES) {
    const px = -b.dz, pz = b.dx, hl = b.hl + 2, a = Math.atan2(b.dx, b.dz);
    const ax = b.cx - b.dx * hl, az = b.cz - b.dz * hl, bx = b.cx + b.dx * hl, bz = b.cz + b.dz * hl;
    parts.push(tint(new THREE.BoxGeometry(b.hw * 2, 1.4, hl * 2).rotateY(a).translate(b.cx, -0.72, b.cz), '#bfb398'));       // the deck
    parts.push(tint(new THREE.BoxGeometry(b.hw * 2 + 0.6, 0.5, hl * 2).rotateY(a).translate(b.cx, -1.6, b.cz), '#a99d82')); // its cornice
    for (const s of [-1, 1]) {
      const ox = px * s * (b.hw - 0.3), oz = pz * s * (b.hw - 0.3);
      laid(ax + ox, az + oz, bx + ox, bz + oz, 0.6, 0, 1.05, '#e2dac6', 0, true);                 // the balustrade
      laid(ax + ox, az + oz, bx + ox, bz + oz, 0.8, 1.05, 1.2, '#cfc6b0', 0, false);              // its rail
      for (const e of [-1, 1]) { // a pillar with a lamp at each end
        const x = b.cx + b.dx * e * hl + ox, z = b.cz + b.dz * e * hl + oz;
        parts.push(tint(new THREE.BoxGeometry(1, 1.8, 1).rotateY(a).translate(x, 0.9, z), '#d6cdb6'));
        grid.add({ cx: x, cz: z, hx: 0.5, hz: 0.5, a, h: 1.8 });
      }
    }
    const piers = Math.max(1, Math.round((RIVER_W - 4) / 10));
    for (let k = 1; k <= piers; k++) {
      const t = -half + (RIVER_W * k) / (piers + 1), x = b.cx + b.dx * t, z = b.cz + b.dz * t;
      if (Math.abs(t) > half - 2) continue;
      parts.push(tint(new THREE.BoxGeometry(b.hw * 2 - 1, 2.4, 2.2).rotateY(a).translate(x, -2.6, z), '#a99d82'));
    }
    city.labels.push({ text: 'PUENTE · ' + (b.name || ''), x: b.cx + px * (b.hw + 14), z: b.cz + pz * (b.hw + 14), kind: 'street' });
  }
  if (parts.length) {
    const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    m.castShadow = m.receiveShadow = true; scene.add(m);
  }
  const mid = RIVER[Math.floor(RIVER.length * 0.3)];
  city.labels.push({ text: 'RÍO ALMENDARES', x: mid[0] + 30, z: mid[1], kind: 'water' });
  return { onBridge };
}
