// Street lamps: Poly Haven's CC0 "street_lamp_01" (a cast-iron post with a glazed lantern and a ladder bar), pulled out of its .blend
// (assets/lamp: the model, a lighter copy for distance, colour, normal, packed cavity/roughness/metalness and the glass's opacity).
// - Detail: the full model (30 000 triangles) for the lamps nearest the camera, the light copy (1 900) for the rest, in 240 m tiles.
// - Light: by night the bulb and the lantern's grimy glass glow, a halo hangs round the lantern and a pool of light lies under it
//   (city.js), and the nearest lamps light the street for real (daynight.js asks lampLevel()).
// - Flicker: now and then a lamp near you stutters (a failing lamp: quick on-off chatter, dim spells, sometimes out for a few seconds
//   before it strikes back), with a quiet mains hum and a tick at each strike; a few lamps are faulty and do it more often.
// - Physics: a car that clips a lamp makes it shudder on its springy post (and flicker); a hard hit knocks it over: it pivots on its
//   foot under gravity, crashes down, bounces and lies there dark, and the street is clear where it stood.
import { loadRadius } from './streaming.js';
import * as THREE from 'three';
import { loadMesh } from './meshbin.js';
import { SHADOW } from './shadows.js';
import { view, Culled, tileMode } from './viewcull.js';
import { postPose, startFall, shudder, swinging, fall } from './postphysics.js';   // (what a post does when it is hit: shared with the road signs)

const HI_N = 6, HI_RANGE = 30, TILE = 160, FAR_TILE = 200; // full models near; light copies; very light copies for tiles further than FAR_TILE m
/** A car hitting a lamp faster than this (m/s, into it) knocks it over. */
export const LAMP_DOWN = 9.5;
/** What a lamp is once it has broken off (physics/poles.js): cast iron, heaviest at the foot; the spots of it that can touch things, as [x, y, z, radius]. */
const POST = { kg: 95, com: 1.45, len: 3.9, points: [[0, 0.12, 0, 0.12], [0.1, 0.05, 0, 0.05], [-0.1, 0.05, 0, 0.05], [0, 0.05, 0.1, 0.05], [0, 0.05, -0.1, 0.05], [0, 0.42, 0, 0.09], [0, 0.65, 0, 0.1], ...[0.85, 1.05, 1.25, 1.45, 1.65, 1.85, 2.05, 2.25, 2.45, 2.8].map((y) => [0, y, 0, 0.055]), [0.3, 2.58, 0, 0.035], [-0.3, 2.58, 0, 0.035], [0, 3.12, 0, 0.11], [0, 3.35, 0, 0.12], [0, 3.6, 0, 0.17], [0, 3.85, 0, 0.05]] };
/** Where car.js reports a car hitting a lamp: hit(lamp index, push x, push z, speed); set by buildLamps. */
export const LAMP_HITS = { hit: null };
let A = null;
/** Loads the lamp's meshes and textures (once). Await before building the city. */
export function loadLampAssets() {
  if (loadLampAssets.p) return loadLampAssets.p;
  const L = new THREE.TextureLoader();
  const tex = (n, srgb = false) => L.loadAsync(`assets/lamp/${n}`).then((t) => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; });
  return (loadLampAssets.p = Promise.all([loadMesh('assets/lamp/lamp.bin'), loadMesh('assets/lamp/lamp_lo.bin'), loadMesh('assets/lamp/lamp_far.bin'), tex('lamp_diff.jpg', true), tex('lamp_nor.jpg'), tex('lamp_arm.jpg'), tex('lamp_opacity.jpg')])
    .then(([hi, lo, far, diff, nor, arm, opa]) => { A = { hi, lo, far, diff, nor, arm, opa }; return A; }));
}

/** The bulb's place in the model (the middle of its part), metres above the lamp's foot. */
export const BULB_Y = 3.27;

// emissive scaled per lamp by its instance colour (the lamp's glow: 1 lit, 0 dark); the instance colour also dims the glass and bulb
const glowing = (m) => {
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\n totalEmissiveRadiance *= vColor.r * vColor.r;\n#endif'); };
  m.customProgramCacheKey = () => 'lamp-glow-v1';
  return m;
};
let mats = null;
function materials() {
  if (mats) return mats;
  const iron = new THREE.MeshStandardMaterial({ map: A.diff, normalMap: A.nor, normalScale: new THREE.Vector2(0.6, 0.6), aoMap: A.arm, roughnessMap: A.arm, metalnessMap: A.arm, roughness: 1, metalness: 1 });
  // (one pass, both faces: three.js otherwise draws see-through two-sided things twice and looks their shader up again for each, every frame)
  const glass = glowing(new THREE.MeshStandardMaterial({ map: A.diff, alphaMap: A.opa, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.08, metalness: 0,
    emissive: '#ffcb7a', emissiveIntensity: 0 }));
  const bulb = glowing(new THREE.MeshStandardMaterial({ color: '#fff3dc', emissive: '#ffd890', emissiveIntensity: 0.2, roughness: 0.3 }));
  return (mats = [iron, glass, bulb]);
}

const M = new THREE.Matrix4(), V = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), C = new THREE.Color();
const VIEW = new THREE.Frustum(), PV = new THREE.Matrix4(), BALL = new THREE.Sphere();
const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * Builds every street lamp. `list`: [x, z, turn, y] records (the lamp's foot; turn: its local +z faces the street); `collide(x0, z0, x1,
 * z1, h)` adds a collision box and returns it. Returns the lamps object: bulbs ([x, z, y] each), setNight(v), level(i), update(dt, cam),
 * hit(i, dx, dz, speed), and `sound` / `fx` to be filled in by the game.
 */
export function buildLamps(scene, list, collide) {
  const [iron, glass, bulb] = materials();
  const lamps = list.map(([x, z, ry, y = 0], i) => ({
    i, x, y, z, ry, hi: -1, glow: 1, broken: false, faulty: Math.random() < 0.04,
    tx: 0, tz: 0, vx: 0, vz: 0, fall: null, flick: null, box: collide(x - 0.17, z - 0.17, x + 0.17, z + 0.17, 4),
  }));
  for (const L of lamps) L.box.lamp = L.i;

  // far copies in tiles; the near full models in one set of slots
  const tiles = new Map();
  for (const L of lamps) { const k = `${Math.floor(L.x / TILE)},${Math.floor(L.z / TILE)}`; (tiles.get(k) || tiles.set(k, []).get(k)).push(L); }
  const make = (parts, n, shadow) => parts.map((geo, p) => {
    const m = new THREE.InstancedMesh(geo, [iron, glass, bulb][p], n);
    m.castShadow = shadow && p === 0; m.receiveShadow = p === 0; m.name = 'street lamp'; // (only the near ones cast: a far post's shadow is a hair)
    if (p > 0) { for (let k = 0; k < n; k++) m.setColorAt(k, C.setRGB(1, 1, 1)); m.renderOrder = p === 1 ? 2 : 0; }
    scene.add(m); return m;
  });
  const tileSets = [], order = [];
  for (const group of tiles.values()) {
    const cx = group.reduce((s, L) => s + L.x, 0) / group.length, cz = group.reduce((s, L) => s + L.z, 0) / group.length;
    let r = 0, y0 = Infinity, y1 = -Infinity; for (const L of group) { r = Math.max(r, Math.hypot(L.x - cx, L.z - cz)); y0 = Math.min(y0, L.y); y1 = Math.max(y1, L.y); }
    // the tile's ball round all its copies', and its run in the shared meshes (the light copy's and the lightest's)
    const set = { cx, cz, isFar: 0, ball: [cx, (y0 + y1) / 2 + 2.5, cz, Math.hypot(r, (y1 - y0) / 2) + 5.5, 0] };
    set.runs = [0, 1].map(() => ({ from: order.length, to: order.length + group.length, mode: 0 })); tileSets.push(set);
    for (const L of group) { L.loIdx = order.length; L.tile = set; order.push(L); }
  }
  // One mesh for each part, light and lightest, for all the lamps (a handful of draw calls, not three for every tile), tile after tile; each
  // frame the copies to be drawn are packed at its front (viewcull.js cullRuns). Each copy's ball: the post and its arm, upright or fallen over.
  const balls = order.map((L) => [L.x, L.y + 2.5, L.z, 5.5, 0]);
  const cut = [A.lo, A.far].map((model) => { const meshes = make(model.parts, order.length, false); for (const m of meshes) m.frustumCulled = false; return new Culled(meshes, balls); });
  const runs = [0, 1].map((k) => tileSets.map((t) => t.runs[k]));
  for (const L of order) L.lo = cut;
  const hi = make(A.hi.parts, HI_N, false), slots = new Array(HI_N).fill(null);
  // the full models (30 000 triangles each) are drawn only for the slots in view, packed at the front of each mesh (see showHi)
  const hiDrawn = hi.slice();
  // the near lamps' shadows come from the light copy (a shadow-only mesh the camera never draws): 30 000 triangles are not needed for a shadow
  const hiShadow = new THREE.InstancedMesh(A.lo.parts[0], iron, HI_N); hiShadow.castShadow = true; hiShadow.layers.set(SHADOW); hiShadow.name = 'street lamp'; scene.add(hiShadow);
  hi.push(hiShadow);
  for (const m of hi) { for (let k = 0; k < HI_N; k++) m.setMatrixAt(k, ZERO); m.frustumCulled = false; }

  const matrixOf = (L) => postPose(L, M);
  const write = (L) => {
    const mx = matrixOf(L), c = C.setRGB(L.glow, L.glow, L.glow);
    if (L.hi >= 0) { hiShadow.setMatrixAt(L.hi, mx); hiShadow.instanceMatrix.needsUpdate = true; } // (the drawn full models: showHi, every frame)
    for (const s of L.lo) s.setAt(L.loIdx, L.hi >= 0 ? ZERO : mx, c); // (drawn at the next cull: update)
  };
  for (const L of lamps) write(L);
  for (const set of cut) set.cull(view, 1); // (all of them in place until the first update culls them)
  // (a tile is 0 near, 1 far, 2 gone: beyond the load radius nothing of it is drawn, streaming.js)
  const lodTiles = (px, pz) => {
    const R = loadRadius();
    for (const t of tileSets) {
      const d = Math.hypot(t.cx - px, t.cz - pz), st = R && d > R + 130 ? 2 : d > FAR_TILE ? 1 : 0;
      t.isFar = st; // (which of its sets is drawn: update)
    }
  };

  const bulbs = lamps.map((L) => [L.x, L.z, L.y + BULB_Y]);
  const down = [];
  const active = new Set(); // lamps moving (shuddering or falling) or flickering
  let night = 0, pick = 0, nextFlicker = 4, hum = 0;

  const api = {
    lamps, bulbs, sound: null, fx: null, onLevel: null,
    /** How lit lamp i is (0 dark .. 1): the flicker and the broken ones. */
    level: (i) => lamps[i].glow,
    /** The clock's night (0 day .. 1 night): the bulbs and glass glow. */
    setNight(v) { night = v; glass.emissiveIntensity = 1.0 * v; bulb.emissiveIntensity = 0.2 + 2.8 * v; },
    /** A knock on lamp i, pushed towards (dx, dz) by a blow of `speed` m/s (a car). */
    hit(i, dx, dz, speed, by = null) {
      const L = lamps[i]; if (!L || L.fall || speed < 1) return;
      const l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
      const s = api.sound, near = s ? Math.max(0, 1 - camDist(L) / 60) : 0;
      if (speed > LAMP_DOWN) { // knocked over: it breaks off above its foot (physics/poles.js)
        startFall(L, ux, uz, speed * 0.06, { ...POST, firm: speed > 14 ? 0 : 2.5 }, by); down.push(L); L.broken = true; L.flick = null; setGlow(L, 0);
        L.box.cx = L.box.cz = 1e7; // nothing stands there any more
        if (s && !s.impacts?.lamp(L, speed, true) && near > 0) s.lampCrash?.(near, true);
        sparks(L, 14);
      } else { // a shudder on its springy post, and the lamp stutters
        L.vx += ux * speed * 0.022; L.vz += uz * speed * 0.022;
        if (!L.broken) startFlicker(L, rnd(0.4, 1.1), 0.25);
        if (s && !s.impacts?.lamp(L, speed, false) && near > 0) s.lampCrash?.(near * Math.min(1, speed / 9), false);
      }
      active.add(L);
    },
    update(dt, cam) {
      api.cam = cam;
      // the near full models: every fifth of a second, the HI_N lamps nearest the camera within range
      if ((pick -= dt) <= 0) {
        pick = 0.2;
        const px = cam.position.x, pz = cam.position.z, near = [];
        lodTiles(px, pz);
        for (const L of lamps) { const d = (L.x - px) ** 2 + (L.z - pz) ** 2; if (d < HI_RANGE * HI_RANGE) near.push([d, L]); }
        near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, HI_N);
        const want = new Set(near.map((n) => n[1]));
        slots.forEach((L, k) => { if (L && !want.has(L)) { slots[k] = null; L.hi = -1; for (const m of hi) { m.setMatrixAt(k, ZERO); m.instanceMatrix.needsUpdate = true; } write(L); } });
        for (const L of want) if (L.hi < 0) { const k = slots.indexOf(null); if (k < 0) break; slots[k] = L; L.hi = k; write(L); }
      }
      // of each tile drawn, only the copies in view (viewcull.js; these copies cast no shadow: the near ones' come from hiShadow)
      for (const t of tileSets) { const mode = t.isFar < 2 ? tileMode(view, ...t.ball) : 0; t.runs[0].mode = t.isFar === 0 ? mode : 0; t.runs[1].mode = t.isFar === 1 ? mode : 0; }
      for (let k = 0; k < 2; k++) cut[k].cullRuns(runs[k], view);
      // a lamp near you starts to flicker now and then (only when the lamps are on)
      if (night > 0.05 && (nextFlicker -= dt) <= 0) {
        nextFlicker = rnd(2.5, 8);
        const cand = lamps.filter((L) => !L.broken && !L.flick && camDist(L) < 55);
        if (cand.length) {
          const faulty = cand.filter((L) => L.faulty), from = faulty.length && Math.random() < 0.6 ? faulty : cand; // the faulty ones go more often
          const L = from[(Math.random() * from.length) | 0];
          startFlicker(L, rnd(0.6, 3.5), Math.random() < 0.15 ? rnd(2, 6) : 0); active.add(L);
        }
      }
      for (const L of down) if (!active.has(L) && L.fall.body.disturbed()) active.add(L);   // (one that lay there, and a car has run into it)
      // the moving and flickering lamps
      let buzz = 0;
      for (const L of active) {
        let moved = false;
        if (L.fall) {
          const ev = fall(L, dt), b = balls[L.loIdx]; b[0] = L.fall.body.p.x; b[1] = L.fall.body.p.y; b[2] = L.fall.body.p.z; const t = L.tile.ball; t[3] = Math.max(t[3], Math.hypot(b[0] - t[0], b[1] - t[1], b[2] - t[2]) + 5.5);   // (it may be carried off: it is looked for where it is)
          if (ev === 'bounce') { const s = api.sound, near = Math.max(0, 1 - camDist(L) / 60); if (s && !s.impacts?.lampLands(L, L.fall.hit, 4) && near > 0) s.lampCrash?.(near, true); sparks(L, 20); }
          moved = true;
          if (ev === 'rest') active.delete(L);
        } else if (swinging(L)) { // the shudder: a stiff, lightly damped spring (about 1.4 swings a second)
          shudder(L, dt);
          moved = true;
        }
        if (L.flick) {
          const f = L.flick; f.t += dt;
          if (f.t >= f.len) { // over: back on, or out for a while and then it strikes back
            if (f.out > 0) { f.t = 0; f.len = f.out + rnd(0.4, 1.2); f.outPhase = f.out; f.out = 0; } else { L.flick = null; setGlow(L, 1); }
          } else if ((f.next -= dt) <= 0) {
            const dark = f.outPhase && f.t < f.outPhase;
            f.next = dark ? 0.1 : rnd(0.03, 0.13);
            const was = L.glow, g = dark ? (Math.random() < 0.06 ? rnd(0.2, 0.5) : 0) : Math.random() < 0.45 ? 0 : Math.random() < 0.3 ? rnd(0.2, 0.6) : 1;
            setGlow(L, g);
            if (g > 0.5 && was < 0.3) tick(L); // the tick of the lamp striking
          }
          if (L.flick) buzz = Math.max(buzz, Math.max(0, 1 - camDist(L) / 30) ** 2);
        }
        if (moved || L.flick) write(L);
        if (!L.fall && !L.flick && !L.vx && !L.vz && !L.tx && !L.tz) active.delete(L);
      }
      showHi(cam);
      // the hum of a failing lamp, quiet, and only near one
      hum += ((night > 0.05 ? buzz : 0) - hum) * Math.min(1, dt * 6);
      api.sound?.lampHum?.(hum);
    },
  };
  LAMP_HITS.hit = api.hit;
  const camDist = (L) => (api.cam ? Math.hypot(L.x - api.cam.position.x, L.z - api.cam.position.z) : 1e9);
  // The full models in view, packed at the front of each mesh and only those drawn (the mesh's count): a slot behind the camera, or an
  // empty one, costs nothing. The ball round a lamp (4.6 m from its foot) holds it standing, shuddering or lying on the ground.
  function showHi(cam) {
    cam.updateMatrixWorld(); VIEW.setFromProjectionMatrix(PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let n = 0;
    for (const L of slots) {
      if (!L || !VIEW.intersectsSphere(BALL.set(L.fall ? L.fall.body.p : V.set(L.x, L.y + 1.6, L.z), 4.6))) continue;
      const mx = matrixOf(L), c = C.setRGB(L.glow, L.glow, L.glow);
      for (const m of hiDrawn) { m.setMatrixAt(n, mx); if (m.instanceColor) m.setColorAt(n, c); }
      n++;
    }
    for (const m of hiDrawn) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  function setGlow(L, g) { if (L.broken) g = 0; if (L.glow === g) return; L.glow = g; api.onLevel?.(L.i, g); }
  function startFlicker(L, len, out) { L.flick = { t: 0, len, out, outPhase: 0, next: 0 }; }
  function tick(L) { const s = api.sound, near = Math.max(0, 1 - camDist(L) / 30); if (s && near > 0 && night > 0.05) s.lampTick?.(near * near); }
  function sparks(L, n) {
    const fx = api.fx; if (!fx?.drops) return;
    const top = L.fall ? [L.x + L.fall.dx * Math.sin(L.fall.a) * BULB_Y, L.y + Math.cos(L.fall.a) * BULB_Y, L.z + L.fall.dz * Math.sin(L.fall.a) * BULB_Y] : [L.x, L.y + BULB_Y, L.z];
    for (let k = 0; k < n; k++) fx.drops.emit({ x: top[0], y: top[1], z: top[2], vx: rnd(-2.5, 2.5), vy: rnd(0.5, 3.5), vz: rnd(-2.5, 2.5), life: rnd(0.25, 0.7), s0: 0.035, s1: 0.01, a: 1, r: 1, g: rnd(0.75, 0.95), b: 0.6, grav: 9.8, drag: 0.3, kind: 2, spin: 0 });
  }
  return api;
}
