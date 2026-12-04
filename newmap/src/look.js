// Isla Roja's skin for the map: its sky, sun and sea, its lawn on the ground (with sand down at the shore and bare soil on the
// steepest banks), the grass blades round the camera and the countryside's trees, palms and bushes. Everything is taken from the
// game (../src, served at /game/); this file only places it on our island.
import * as THREE from 'three';
import { Sky } from '/game/sky.js';
import { Sea } from '/game/water.js';
import { lawnMaterial, grassField } from '/game/grass.js';
import { sceneryParts, depthMaterial, tickWind } from '/game/foliage.js';

// the afternoon (daynight.js's stop at 40 degrees of sun): the sky's colours, the sun's, the ground's
const DAY = {
  hor: new THREE.Color('#f2d1a0'), top: new THREE.Color('#5e93b8'), fog: new THREE.Color('#e6c79a'), sun: new THREE.Color('#ffd7a0'),
  hs: new THREE.Color('#fff1d6'), hg: new THREE.Color('#6b5a48'), sunI: 2.6, stars: 0, lamps: 0,
};
export const SUN_DIR = new THREE.Vector3(-0.7, 0.62, 0.35).normalize();   // from the west-south-west, about 38 degrees up

/** Sky dome, the sun and the sky's light, the haze. Returns { sky, sun, update(camera, focus, reach) }. */
export function lightScene(renderer, scene) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene.background = null;
  scene.fog = new THREE.Fog(DAY.fog.clone(), 1800, 9000);

  const sky = new Sky(renderer, scene);
  sky.set(DAY, 40, SUN_DIR, new THREE.Vector3(0, -1, 0));

  const hemi = new THREE.HemisphereLight(DAY.hs, DAY.hg, 0.2);
  const sun = new THREE.DirectionalLight(DAY.sun, DAY.sunI * 1.25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(hemi, sun, sun.target);

  // the shadows follow what you look at: tight and sharp at street level, the whole island from above
  let reachNow = 0;
  function update(camera, focus, reach) {
    sky.follow(camera);
    if (sky.loaded && sky.dirty) sky.refresh();
    const r = Math.round(Math.min(Math.max(reach, 120), 2900) / 20) * 20;
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(SUN_DIR, r * 2 + 400);
    if (r !== reachNow) {
      reachNow = r;
      Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 10, far: r * 4 + 1200 });
      sun.shadow.normalBias = 0.4 + r / 900;
      sun.shadow.camera.updateProjectionMatrix();
    }
  }
  return { sky, sun, hemi, update };
}

/** The ground: the game's lawn (its grass scan, green and sun-dried), sand at the water's edge, soil on the steep banks. */
export function groundMaterial() {
  const m = lawnMaterial();
  const lawn = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) {
    lawn.call(this, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('diffuseColor.rgb = grassGrade( lawn );', /* glsl */ `diffuseColor.rgb = grassGrade( lawn );
      {
        float gN = texture2D( uDryMap, vWetW.xz * 0.021 ).r, gF = texture2D( uDryMap, vWetW.xz * 0.37 ).g;
        // sand: a beach strip a couple of metres up from the sea, ragged where it meets the grass
        float sand = 1.0 - smoothstep( 1.4, 2.8, vWetW.y + ( gN - 0.5 ) * 2.2 );
        vec3 sandC = vec3( 0.56, 0.47, 0.31 ) * ( 0.86 + 0.24 * gF );
        diffuseColor.rgb = mix( diffuseColor.rgb, sandC, sand );
        // the high ground dries out, the hollows stay green
        diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.06, 1.0, 0.86 ), smoothstep( 60.0, 130.0, vWetW.y ) * 0.6 );
        // the mountainsides: deeper, greener scrub on the slopes, grey limestone where it is too steep to hold any
        vec3 gNrm = normalize( cross( dFdx( vWetW ), dFdy( vWetW ) ) );
        float slope = 1.0 - smoothstep( 0.72, 0.95, abs( gNrm.y ) );
        diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.62, 0.78, 0.55 ), slope * 0.75 );
        float bare = 1.0 - smoothstep( 0.5, 0.68, abs( gNrm.y ) + ( gN - 0.5 ) * 0.25 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.2, 0.195, 0.18 ) * ( 0.75 + 0.5 * gF ), bare * 0.9 );
      }`);
  };
  m.customProgramCacheKey = function () { return 'map1972-ground|' + key.call(this); };
  return m;
}

/** The sea: the game's clear Caribbean water at sea level. */
export function makeSea() {
  const sea = new Sea({ color: '#3fb0b4', opacity: 0.6 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), sea.material);
  water.position.y = -0.2; water.renderOrder = 2; water.receiveShadow = true;
  const deep = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a3a78' }));
  deep.position.y = -40;
  const group = new THREE.Group(); group.add(water, deep);
  return { group, update: (dt) => sea.update(dt) };
}

/**
 * Trees, palms and bushes over the open ground (not on a road, a house or the airport): woods on the hills, palms along the shore and
 * the main roads, scattered trees and bushes in the gardens. Near the camera the detailed models, further off the light ones.
 */
export function plantScenery(scene, world, free) {
  const TILE = 250, W = world.width, D = world.depth;
  let s = 72; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tiles = new Map();
  const add = (kind, x, z, sc) => {
    const y = world.heightAt(x, z);
    const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
    let t = tiles.get(k); if (!t) tiles.set(k, (t = { tree: [], palm: [], bush: [], cx: (Math.floor(x / TILE) + 0.5) * TILE, cz: (Math.floor(z / TILE) + 0.5) * TILE }));
    t[kind].push([x, y, z, sc, rnd() * 6.283, rnd()]);
  };
  // a sample every ~9 m, kept or not by what the ground is
  for (let i = 0; i < (W * D) / 80; i++) {
    const x = (rnd() - 0.5) * W, z = (rnd() - 0.5) * D;
    const y = world.heightAt(x, z), f = free(x, z);
    if (y < 1.2 || !f) continue;
    const r = rnd();
    if (f.shore && r < 0.16) add('palm', x, z, 0.85 + rnd() * 0.35);
    else if (f.roadside && r < 0.07) add('palm', x, z, 0.95 + rnd() * 0.3);
    else if (f.garden && r < 0.06) add(rnd() < 0.55 ? 'tree' : rnd() < 0.5 ? 'palm' : 'bush', x, z, 0.7 + rnd() * 0.5);
    else if (!f.garden && y > 30 && r < 0.25 + Math.min(y / 300, 0.45)) add(rnd() < 0.75 ? 'tree' : 'bush', x, z, 0.8 + rnd() * 0.8);   // woods up the hills
    else if (!f.garden && r < 0.035) add(rnd() < 0.6 ? 'tree' : 'bush', x, z, 0.7 + rnd() * 0.7);
  }

  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  const PLACE = {
    tree: (e) => [e[0], e[1] - 0.1, e[2], e[3], e[3] * (0.9 + e[5] * 0.4), e[3], e[4]],
    palm: (e) => [e[0], e[1] - 0.1, e[2], e[3], e[3], e[3], e[4]],
    bush: (e) => [e[0], e[1] - 0.05, e[2], e[3], e[3], e[3], e[4]],
  };
  const build = (t, lod) => {
    const g = new THREE.Group();
    for (const kind of ['tree', 'palm', 'bush']) {
      const list = t[kind]; if (!list.length) continue;
      for (const [geo, mat, tinted] of sceneryParts(kind, lod)) {
        const m = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((e, n) => {
          const [x, y, z, sx, sy, sz, ry] = PLACE[kind](e);
          m.setMatrixAt(n, M4.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, ry), S.set(sx, sy, sz)));
          if (tinted) m.setColorAt(n, C.setRGB(0.8 + ((e[4] * 7.13) % 1) * 0.26, 0.86 + ((e[4] * 3.31) % 1) * 0.2, 0.76 + ((e[4] * 5.77) % 1) * 0.22));
        });
        m.castShadow = true; m.receiveShadow = !tinted; m.customDepthMaterial = depthMaterial(mat);
        m.computeBoundingSphere(); g.add(m);
      }
    }
    return g;
  };
  const group = new THREE.Group(), list = [];
  let count = 0;
  for (const t of tiles.values()) {
    count += t.tree.length + t.palm.length + t.bush.length;
    const near = build(t, 0), far = build(t, 1);
    near.visible = false; group.add(near, far);
    list.push({ t, near, far });
  }
  const NEAR = 420;
  return {
    group, count,
    update(dt, camera) {
      tickWind(dt);
      const p = camera.position;
      for (const { t, near, far } of list) {
        const d = Math.hypot(t.cx - p.x, t.cz - p.z) + Math.max(0, p.y - 300) * 0.6;
        near.visible = d < NEAR; far.visible = !near.visible;
      }
    },
  };
}

/** The grass blades round the camera, on open ground only. */
export function grassBlades(scene, world, free) {
  const field = grassField(scene, [], {
    ground: (x, z) => { const y = world.heightAt(x, z); return y > 2.2 && free(x, z) ? y : null; },
  });
  return field;
}
