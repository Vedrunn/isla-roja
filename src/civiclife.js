// What brings the civic buildings (civic.js) to life: the painted signs and posters of 1970 on their walls, pigeons in the
// cathedral's atrium that fly up when one walks into them, candles on the graves and strings of bulbs over the restaurant's terrace
// after dark, and their sounds: the angelus bell, the pigeons, crickets at night, the surf, and a son band at the restaurant.
// Everything here is small: one map and one material for all the signs, two instanced meshes for the birds, one for the bulbs and one
// cloud of points for every light; each is hidden when the camera is far from it.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Radio } from './radio.js';
import { STATIONS } from './radiomusic.js';
import { lawnMaterial } from './grass.js';

const SEEN = 160;   // m: signs, lights and birds are not drawn beyond this
const rand = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------------------------------------------------------------- the painted signs, one sheet
const SHEET = 1024;
const SIGNS = { zafra: [0, 0, 400, 640], patria: [400, 0, 400, 640], cdr: [0, 640, 512, 280], menu: [512, 640, 240, 320], carnaval: [760, 640, 256, 370] };

function paintSheet(canvas) {
  const g = canvas.getContext('2d'), R = rand(1970);
  const text = (s, x, y, size, colour, max) => { g.font = `700 ${size}px Oswald, Impact, sans-serif`; g.fillStyle = colour; g.fillText(s, x, y, max); };
  const panel = (name, draw) => {
    const [x, y, w, h] = SIGNS[name];
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    draw(w, h);
    for (let i = 0; i < (w * h) / 2200; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '236,228,208' : '50,38,28'},${0.04 + R() * 0.07})`; g.fillRect(R() * w, R() * h, 2 + R() * 8, 14 + R() * 90); }   // rain and sun
    for (let i = 0; i < (w * h) / 700; i++) { g.fillStyle = `rgba(176,160,132,${0.35 + R() * 0.5})`; g.fillRect(R() * w, R() * h, 1 + R() * 4, 1 + R() * 3); }                                 // flakes
    g.restore();
  };
  const star = (x, y, r, colour) => { g.fillStyle = colour; g.beginPath(); for (let i = 0; i < 10; i++) { const t = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? r * 0.4 : r; g.lineTo(x + Math.cos(t) * k, y + Math.sin(t) * k); } g.fill(); };
  panel('zafra', (w, h) => {
    g.fillStyle = '#b3261e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8a628'; g.beginPath(); g.arc(w / 2, h - 150, 130, Math.PI, 0); g.fill();
    for (let i = 0; i < 11; i++) { const x = 22 + i * 36, top = h - 230 - ((i * 61) % 80); g.fillStyle = i % 2 ? '#1f4a35' : '#2f6a45'; g.fillRect(x, top, 12, h - 100 - top); for (const e of [-1, 1]) { g.beginPath(); g.moveTo(x + 6, top + 10); g.quadraticCurveTo(x + 6 + e * 30, top - 40, x + 6 + e * 56, top + 16); g.quadraticCurveTo(x + 6 + e * 26, top - 12, x + 6, top + 10); g.fill(); } }
    g.fillStyle = '#efe3c6'; g.fillRect(0, h - 104, w, 104);
    text('1970', w / 2, 52, 64, '#f4ead0'); text('LOS DIEZ', w / 2, 130, 84, '#f4ead0', 370); text('MILLONES', w / 2, 222, 98, '#f4ead0', 370); text('¡VAN!', w / 2, 322, 110, '#f4ead0');
    text('LA ZAFRA ES DE TODOS', w / 2, h - 52, 42, '#1e1c1a', 370);
  });
  panel('patria', (w, h) => {
    g.fillStyle = '#e6dcc0'; g.fillRect(0, 0, w, h);
    const fy = 40, fh = 200;   // the flag: five stripes, the red triangle, the star
    for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#f2eee2' : '#1d3f7c'; g.fillRect(0, fy + (i * fh) / 5, w, fh / 5); }
    g.fillStyle = '#b3261e'; g.beginPath(); g.moveTo(0, fy); g.lineTo(fh * 0.866, fy + fh / 2); g.lineTo(0, fy + fh); g.fill(); star(58, fy + fh / 2, 40, '#f2eee2');
    text('PATRIA', w / 2, 326, 112, '#1c1a16', 370); text('O MUERTE', w / 2, 424, 88, '#1c1a16', 370); text('¡VENCEREMOS!', w / 2, 542, 68, '#b3261e', 376);
  });
  panel('cdr', (w, h) => {
    g.fillStyle = '#1d4a7a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#efe3c6'; g.lineWidth = 8; g.strokeRect(12, 12, w - 24, h - 24);
    text('C.D.R.  Nº 7', w / 2, 72, 84, '#efe3c6'); text('EN CADA CUADRA', w / 2, 162, 58, '#f0c24a', 460); text('UN COMITÉ', w / 2, 228, 62, '#f0c24a');
  });
  panel('menu', (w, h) => {
    g.fillStyle = '#6b4a2c'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f2a25'; g.fillRect(12, 12, w - 24, h - 24);
    text('HOY', w / 2, 52, 50, '#e9e4d4');
    [['PESCADO FRITO', '$1.20'], ['ARROZ CON', ''], ['MARISCOS', '$2.10'], ['YUCA CON MOJO', '$0.45'], ['CERVEZA', '$0.60'], ['CAFÉ', '$0.10']].forEach(([a, b], i) => {
      g.textAlign = 'left'; text(a, 24, 100 + i * 34, 22, '#e9e4d4', 140); g.textAlign = 'right'; text(b, w - 24, 100 + i * 34, 22, '#e9c36a'); g.textAlign = 'center';
    });
  });
  panel('carnaval', (w, h) => {
    g.fillStyle = '#e9dfc4'; g.fillRect(0, 0, w, h);
    [['#b3261e', 70, 130, 58], ['#e8a628', 178, 122, 46], ['#1d5a58', 128, 190, 66], ['#7a3b78', 62, 232, 34], ['#2f6a45', 204, 226, 40]].forEach(([c, x, y, r]) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); });
    for (let i = 0; i < 90; i++) { g.fillStyle = ['#b3261e', '#e8a628', '#1d5a58'][i % 3]; g.fillRect(R() * w, 62 + R() * 220, 6, 6); }
    text('CARNAVAL', w / 2, 36, 52, '#1c1a16', 236); text('DE LA HABANA', w / 2, 308, 34, '#b3261e', 236); text('JULIO 1970', w / 2, 348, 30, '#1c1a16');
  });
}

/** One sign: a w × h m plane at (x, y, z) facing `turn` (rotation about y), showing its part of the sheet. */
function sign(name, x, y, z, turn, w, h) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, [sx, sy, sw, sh] = SIGNS[name];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (sx + uv.getX(i) * sw) / SHEET, 1 - (sy + (1 - uv.getY(i)) * sh) / SHEET);
  g.rotateY(turn); g.translate(x, y, z);
  return g;
}

/** A soft round glow, for the points. */
function glowMap() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,236,190,0.9)'); gr.addColorStop(0.45, 'rgba(255,170,70,0.25)'); gr.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- the pigeons
function pigeonGeometry() {
  const part = (g, colour) => { const c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
  const body = new THREE.SphereGeometry(1, 8, 6); body.scale(0.07, 0.066, 0.13); body.translate(0, 0.11, 0);
  const neck = new THREE.SphereGeometry(1, 6, 5); neck.scale(0.045, 0.055, 0.045); neck.translate(0, 0.165, 0.09);
  const head = new THREE.SphereGeometry(0.036, 7, 5); head.translate(0, 0.21, 0.11);
  const beak = new THREE.ConeGeometry(0.011, 0.04, 4); beak.rotateX(Math.PI / 2); beak.translate(0, 0.205, 0.158);
  const tail = new THREE.BoxGeometry(0.07, 0.014, 0.11); tail.translate(0, 0.11, -0.16);
  const legs = [-0.028, 0.028].map((x) => { const l = new THREE.BoxGeometry(0.012, 0.06, 0.012); l.translate(x, 0.03, 0.01); return part(l, '#a5483f'); });
  return mergeGeometries([part(body, '#7d838c'), part(neck, '#4d6660'), part(head, '#5c636e'), part(beak, '#2b2b2b'), part(tail, '#44474e'), ...legs]);
}
function wingGeometry() {
  const g = new THREE.BufferGeometry(), v = [], tri = (s) => v.push(0.04 * s, 0.13, 0.07, 0.27 * s, 0.19, -0.02, 0.04 * s, 0.13, -0.09);
  tri(1); tri(-1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  return g;
}

export class CivicLife {
  /** `spots`: civic.js's places; `scene`: the game's. `game` is set later (main.js): the clock, the player, the sound. */
  constructor(scene, spots) {
    this.spots = spots; this.game = null; this.groups = []; this.t = 0;
    this.lawns = [];   // where grass blades grow (nmworld hands these to grass.js)
    const R = rand(1959);
    this.glows = [];   // [x, y, z] of every candle flame and bulb
    this.lawn(scene, spots);
    this.walls(scene, spots);
    this.lights(scene, spots, R);
    this.flock(scene, spots, R);
  }

  /** A group drawn only near its place. */
  group(scene, x, z, reach = SEEN) { const g = new THREE.Group(); g.userData = { x, z, reach }; scene.add(g); this.groups.push(g); return g; }

  /** The parish garden's turf, a little over the graded ground and under its paths (grass.js: the parks' lawn). */
  lawn(scene, { parish }) {
    if (!parish) return;
    const g = new THREE.PlaneGeometry(51.4, 55.4, 26, 28); g.rotateX(-Math.PI / 2); g.rotateY(parish.a);
    const [x, z] = parish.at(26, 28); g.translate(x, parish.y - 0.035, z);
    const mesh = new THREE.Mesh(g, lawnMaterial()); mesh.receiveShadow = true; scene.add(mesh);
    // the blades: everywhere but the paths, the fountain's paving and the church ([x0, x1, v0, v1] in the model's frame)
    this.lawns = [[1, 22.6, 1, 8.6], [29.4, 51, 1, 8.6], [1, 18.6, 8.6, 11.6], [33.4, 51, 8.6, 11.6], [1, 18.6, 14.4, 22.6], [33.4, 51, 14.4, 22.6],
      [1, 13.6, 22.6, 55], [38, 51, 22.6, 55], [13.6, 38, 50, 55]].map(([x0, x1, v0, v1]) => {
      const [cx, cz] = parish.at((x0 + x1) / 2, (v0 + v1) / 2);
      return { cx, cz, hx: (x1 - x0) / 2, hz: (v1 - v0) / 2, a: parish.a, y: parish.y - 0.035 };
    });
  }

  walls(scene, { apartments, restaurants, safehouse }) {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = SHEET; paintSheet(canvas);
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const material = new THREE.MeshStandardMaterial({ map, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    document.fonts?.load?.('700 80px Oswald').then(() => { paintSheet(canvas); map.needsUpdate = true; }).catch(() => {});   // (again, once the letters are there)
    /** `list`: [name, x, v, z, w, h, side] in the model's frame (x along its front, v back from it); side: 0 front, 1 its right end, -1 its left. */
    const put = (place, list) => {
      const geos = list.map(([name, x, v, z, w, h, side]) => { const [wx, wz] = place.at(x, v); return sign(name, wx, place.y + z, wz, place.a + (side * Math.PI) / 2, w, h); });
      const mesh = new THREE.Mesh(mergeGeometries(geos), material); mesh.receiveShadow = true;
      const [cx, cz] = place.at(list[0][1], list[0][2]);
      this.group(scene, cx, cz).add(mesh);
    };
    // (on the blank middle of an end wall, between its windows)
    apartments.forEach((p, i) => { put(p, [[i % 2 ? 'patria' : 'zafra', 29.63, 6.45, 6.3, 3.2, 5.1, 1]]); put(p, [[i % 2 ? 'zafra' : 'patria', 0.57, 6.45, 6.3, 3.2, 5.1, -1]]); });
    restaurants.forEach((p) => put(p, [['menu', 6.2, -6.88, 1.55, 0.72, 0.96, 0], ['carnaval', -0.03, 8.72, 1.75, 0.9, 1.3, -1]]));
    if (safehouse) put(safehouse, [['cdr', 10.03, 4.5, 2.0, 2.4, 1.31, 1]]);
  }

  lights(scene, { cemetery, restaurants }, R) {
    if (typeof document === 'undefined') return;
    const spots = [], add = (place, x, v, z, size, list) => { const [wx, wz] = place.at(x, v); list.push([wx, place.y + z, wz, size]); };
    // the candles, in their red glass
    if (cemetery) {
      const n = cemetery.candles.length, jar = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.038, 0.14, 7), new THREE.MeshStandardMaterial({ color: '#8e2a20', roughness: 0.25, emissive: '#ff5a20', emissiveIntensity: 0 }), n);
      const m = new THREE.Matrix4(), flames = [];
      cemetery.candles.forEach(([x, v, z], i) => { const [wx, wz] = cemetery.at(x, v); jar.setMatrixAt(i, m.makeTranslation(wx, cemetery.y + z + 0.07, wz)); add(cemetery, x, v, z + 0.18, 0.42, flames); });
      jar.computeBoundingSphere(); this.jar = jar.material;
      this.group(scene, ...cemetery.at(14, 23), 110).add(jar);
      spots.push({ at: cemetery.at(14, 23), list: flames });
    }
    // the bulbs, strung from column to sign post and back across each terrace
    for (const p of restaurants) {
      const path = [[0.1, -0.95, 3.35], [6.2, -6.75, 3.45], [11, -0.95, 3.45], [15.8, -6.75, 3.45], [21.9, -0.95, 3.35]], at = [], wire = [];
      for (let k = 0; k + 1 < path.length; k++) {
        const [a, b] = [path[k], path[k + 1]], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.75);
        const point = (t) => { const [x, z] = p.at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); return [x, p.y + a[2] + (b[2] - a[2]) * t - 1.4 * t * (1 - t), z]; };
        for (let i = 0; i < n; i++) { wire.push(...point(i / n), ...point((i + 1) / n)); const q = point((i + 0.5) / n); at.push([q[0], q[1] - 0.07, q[2], 0.55]); }
      }
      const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 7, 5), (this.bulb ??= new THREE.MeshBasicMaterial()), at.length), m = new THREE.Matrix4();
      at.forEach(([x, y, z], i) => bulbs.setMatrixAt(i, m.makeTranslation(x, y, z))); bulbs.computeBoundingSphere();
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
      const g = this.group(scene, ...p.at(11, -3));
      g.add(bulbs, new THREE.LineSegments(lg, (this.wire ??= new THREE.LineBasicMaterial({ color: '#1b1a18' }))));
      spots.push({ at: p.at(11, -3), list: at });
    }
    // their glow, after dark: one cloud of points a place
    const map = glowMap();
    this.halos = spots.map(({ at, list }) => {
      const sizes = list[0][3], g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([x, y, z]) => [x, y, z]), 3)); g.computeBoundingSphere();
      const mat = new THREE.PointsMaterial({ map, size: sizes, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
      const points = new THREE.Points(g, mat);
      this.group(scene, ...at).add(points);
      return points;
    });
  }

  flock(scene, { atrium }, R) {
    if (!atrium) return;
    const N = 16;
    const body = new THREE.InstancedMesh(pigeonGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), N);
    const wing = new THREE.InstancedMesh(wingGeometry(), new THREE.MeshStandardMaterial({ color: '#8b9099', roughness: 0.8, side: THREE.DoubleSide }), N);
    for (const m of [body, wing]) { m.frustumCulled = false; m.castShadow = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    const [cx, cz] = atrium.at(13, 4.5);
    this.group(scene, cx, cz, 90).add(body, wing);
    const ground = atrium.y + 0.02;
    this.birds = Array.from({ length: N }, () => {
      const [x, z] = atrium.at(9.5 + R() * 7, 2.2 + R() * 5.8);
      return { x, z, y: ground, hx: x, hz: z, turn: R() * 6.28, mode: 'walk', t: R() * 3, vx: 0, vz: 0, vy: 0, seed: R() * 100 };
    });
    this.body = body; this.wing = wing; this.home = { x: cx, z: cz, y: ground };
  }

  /** The birds: pecking and walking; up and round when somebody comes close (or something fast), and down again when the coast is clear. */
  birdsStep(dt, P) {
    const H = this.home, near = P && Math.abs(P.y - H.y) < 4 ? P : null;
    const fright = near && this.birds.some((b) => b.mode !== 'fly' && Math.hypot(b.x - near.x, b.z - near.z) < 3.2);
    const d = new THREE.Object3D(); let took = false;
    this.birds.forEach((b, i) => {
      b.t -= dt;
      if (b.mode !== 'fly' && fright && Math.hypot(b.x - near.x, b.z - near.z) < 9) {
        const a = Math.atan2(b.x - near.x, b.z - near.z) + (b.seed % 1) - 0.5;
        Object.assign(b, { mode: 'fly', t: 7 + (b.seed % 5), vx: Math.sin(a) * 4.5, vz: Math.cos(a) * 4.5, vy: 3 + (b.seed % 2) }); took = true;
      }
      let flap = 0.15, tip = 0;
      if (b.mode === 'fly') {
        // away and up, then round the atrium, then home once the time is up and nobody stands there
        const clear = !near || Math.hypot(b.hx - near.x, b.hz - near.z) > 6;
        const down = b.t < 0 && clear, r = 9 + (b.seed % 4), a = this.t * 0.7 + b.seed;
        const tx = down ? b.hx : H.x + Math.cos(a) * r, tz = down ? b.hz : H.z + Math.sin(a) * r, ty = down ? H.y : H.y + 7 + (b.seed % 3);
        const k = Math.min(1, dt * 1.3), dist = Math.hypot(tx - b.x, tz - b.z), speed = down ? Math.min(5, 1 + dist) : 6;
        b.vx += (((tx - b.x) / (dist || 1)) * speed - b.vx) * k; b.vz += (((tz - b.z) / (dist || 1)) * speed - b.vz) * k; b.vy += (Math.max(-2.5, Math.min(2.5, ty - b.y)) - b.vy) * k;
        b.x += b.vx * dt; b.z += b.vz * dt; b.y = Math.max(H.y, b.y + b.vy * dt); b.turn = Math.atan2(b.vx, b.vz);
        flap = Math.sin(this.t * 22 + b.seed) * 2.4;
        if (down && dist < 0.35 && b.y - H.y < 0.25) { b.mode = 'walk'; b.y = H.y; b.t = 1 + (b.seed % 3); }
      } else {
        if (b.t <= 0) { b.mode = b.mode === 'walk' ? 'peck' : 'walk'; b.t = 0.6 + Math.random() * 2.2; if (b.mode === 'walk') b.turn = Math.hypot(b.x - b.hx, b.z - b.hz) > 1.6 ? Math.atan2(b.hx - b.x, b.hz - b.z) : Math.random() * 6.28; }
        if (b.mode === 'walk') { b.x += Math.sin(b.turn) * 0.28 * dt; b.z += Math.cos(b.turn) * 0.28 * dt; }
        else tip = Math.max(0, Math.sin(this.t * 7 + b.seed)) * 0.7;
      }
      d.position.set(b.x, b.y, b.z); d.rotation.set(tip, b.turn, 0, 'YXZ'); d.scale.set(1, 1, 1); d.updateMatrix(); this.body.setMatrixAt(i, d.matrix);
      // folded on the ground (drawn in close), spread and beating in the air
      if (b.mode === 'fly') { d.position.y += 0.13 * (1 - flap); d.scale.set(1.35, flap, 1); } else d.scale.set(0.3, 0.55, 1);
      if (b.mode !== 'fly') d.position.y += 0.055;
      d.updateMatrix(); this.wing.setMatrixAt(i, d.matrix);
    });
    this.body.instanceMatrix.needsUpdate = this.wing.instanceMatrix.needsUpdate = true;
    if (took) this.flutter();
  }

  update(dt, cam) {
    this.t += dt;
    for (const g of this.groups) g.visible = Math.hypot(cam.position.x - g.userData.x, cam.position.z - g.userData.z) < g.userData.reach;
    const G = this.game, night = G?.clock?.night ?? 0;
    // by day the glass of the bulbs is dull; after dark they burn, and the candles with them
    this.bulb?.color.setRGB(0.55 + 2.2 * night, 0.5 + 1.5 * night, 0.4 + 0.6 * night);
    if (this.jar) this.jar.emissiveIntensity = 1.4 * night;
    this.halos?.forEach((h, i) => { h.material.opacity = Math.min(1, night * 1.3) * (0.82 + 0.1 * Math.sin(this.t * 9 + i) + 0.08 * Math.sin(this.t * 23 + i * 2)); h.visible = night > 0.03; });
    const playing = G?.state === 'play';
    if (this.birds && this.body.parent.visible) this.birdsStep(Math.min(dt, 0.05), playing ? G.playerPos?.() && { x: G.playerPos().x, z: G.playerPos().z, y: G.player?.mesh?.position.y ?? this.home.y } : null);
    this.sound(playing);
  }

  // ---------------------------------------------------------------- the sounds
  /** The nodes, made once the game has sound. */
  wireSound() {
    const S = this.game?.sound, C = S?.ctx;
    if (!C || !S.bus?.ambient) return null;
    if (this.au) return this.au;
    const gain = (v, to) => { const g = C.createGain(); g.gain.value = v; g.connect(to); return g; };
    const out = gain(1, S.bus.ambient);
    // the surf: noise, dulled, swelling and falling back
    const src = C.createBufferSource(); src.buffer = S.noise; src.loop = true; src.playbackRate.value = 0.6;
    const low = C.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 650;
    const swell = gain(0.55, out), surf = gain(0, swell); surf.disconnect(); src.connect(low).connect(surf).connect(swell);
    const lfo = C.createOscillator(); lfo.frequency.value = 0.11; const depth = C.createGain(); depth.gain.value = 0.45; lfo.connect(depth).connect(swell.gain);
    src.start(); lfo.start();
    // the band: the car radio's instruments, played in the open (radio.js)
    const music = gain(0, out), band = Object.create(Radio.prototype);
    Object.assign(band, { g: this.game, music, in: music, echo: C.createGain(), strings: new Map() });
    return (this.au = { C, S, out, surf, band, music, step: 0, next: 0, coo: 0, cricket: 0, hour: null });
  }

  /** A short sound at a level: a tone falling from f to `to`, over `len` s. */
  blip(t, f, to, level, len, type = 'sine') {
    const { C, out } = this.au, o = C.createOscillator(), g = C.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + Math.min(0.03, len * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02);
  }

  /** One stroke of the great bell: the hum, the prime, the minor third, the fifth and the nominal, each dying at its own pace. */
  stroke(t, level) { for (const [k, v, len] of [[0.5, 0.5, 4.5], [1, 0.8, 3.2], [1.19, 0.55, 2.4], [1.5, 0.3, 1.8], [2, 0.6, 1.4], [2.66, 0.2, 0.8]]) this.blip(t, 294 * k, 293 * k, level * v, len); }

  flutter() {
    const a = this.au; if (!a) return;
    for (let i = 0; i < 16; i++) {
      const t = a.C.currentTime + 0.01 + i * 0.055 + Math.random() * 0.03, s = a.C.createBufferSource(), b = a.C.createBiquadFilter(), g = a.C.createGain();
      s.buffer = a.S.noise; b.type = 'bandpass'; b.frequency.value = 900 + Math.random() * 900; b.Q.value = 0.8;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22 * (1 - i / 18), t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      s.connect(b).connect(g).connect(a.out); s.start(t, Math.random()); s.stop(t + 0.07);
    }
  }

  sound(playing) {
    const a = this.wireSound(); if (!a) return;
    const G = this.game, t = a.C.currentTime;
    a.out.gain.setTargetAtTime(playing ? 1 : 0, t, 0.1);
    if (!playing) return;
    const P = G.playerPos(), hour = G.clock.hour, night = G.clock.night, rain = G.gfx?.weather?.rain || 0;
    const far = (p) => (p ? Math.hypot(P.x - p[0], P.z - p[1]) : Infinity);
    const near = (d, from, to) => Math.max(0, Math.min(1, (to - d) / (to - from))) ** 2;
    const { atrium, cemetery, parish, apartments, restaurants } = this.spots;
    const garden = far(parish?.at(26, 20)), church = Math.min(far(atrium?.at(13, 8)), garden), graves = far(cemetery?.at(14, 23));
    // the angelus, at six, at noon and at six again: three threes
    const h = Math.floor(hour);
    if (a.hour !== null && h !== a.hour && h % 6 === 0 && h !== 0 && church < 260) for (let i = 0; i < 9; i++) this.stroke(t + 0.1 + i * 1.7 + Math.floor(i / 3) * 2.2, 0.16 * (0.15 + 0.85 * near(church, 30, 260)));
    a.hour = h;
    // pigeons murmuring by day, crickets by night
    const birds = Math.max(near(church, 6, 34), near(graves, 10, 40), near(garden, 16, 50));
    if (birds > 0.01 && night < 0.3 && rain < 0.3 && t > a.coo) {
      a.coo = t + 1.6 + Math.random() * 3.5;
      const f = 380 + Math.random() * 90;
      this.blip(t + 0.02, f, f * 1.12, 0.035 * birds, 0.16); this.blip(t + 0.24, f * 1.18, f * 0.86, 0.05 * birds, 0.42);
    }
    const shore = Math.min(...[...apartments, ...restaurants].map((p) => far(p.at(11, 4))), Infinity);
    const dark = Math.max(near(graves, 12, 60), near(church, 12, 50), near(shore, 10, 60) * 0.6);
    if (dark > 0.01 && night > 0.6 && rain < 0.3 && t > a.cricket) {
      a.cricket = t + 0.45 + Math.random() * 0.7;
      const f = 4300 + Math.random() * 500;
      for (let i = 0; i < 3; i++) this.blip(t + 0.02 + i * 0.055, f, f, 0.012 * dark, 0.035);
    }
    a.surf.gain.setTargetAtTime(0.22 * near(shore, 15, 110), t, 0.3);
    // the son at El Marinero, from late morning to the small hours; not against the car's own radio
    const d = Math.min(...restaurants.map((p) => far(p.at(11, -3))), Infinity);
    const level = (hour >= 11 || hour < 2) && !G.radio?.on ? near(d, 7, 55) : 0;
    a.music.gain.setTargetAtTime(0.3 * level, t, 0.25);
    if (level <= 0) { a.next = 0; return; }
    const son = STATIONS.find((s) => s.id === 'son');
    if (a.next < t) a.next = t + 0.05;
    while (a.next < t + 0.3) { for (const e of son.play(a.step % 16, Math.floor(a.step / 16))) a.band.note(e, a.next); a.next += 60 / son.bpm / 4; a.step++; }
  }
}
