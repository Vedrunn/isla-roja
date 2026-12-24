// El Morro's lighthouse: a tall riveted iron tower in black and white bands on a dressed-stone plinth, a gallery on brackets with an iron
// railing, a glazed lantern with a Fresnel lens and a red dome, modelled in Blender (tools/lighthouse). Two detail levels ('IRB1', as the
// hero buildings): assets/lighthouse/lighthouse.irb up close, lighthouse_far.irb past FAR metres. The model's origin is on its axis at the
// plinth's top, its door towards +z.
// After dark the lamp and the small windows glow and a beam turns from the lens. The beam only shines out over the water: at load the
// ground is sampled along 72 bearings from the tower, and the bearings that run straight down to the water and stay over it make the
// seaward arc. As the beam turns it fades out at the arc's ends and stays dark over the land (the lantern's landward side is screened, as
// on real harbour lights). Nothing here adds a THREE light (that would rebuild every material's program): the beam is an open additive cone
// and the lens a glow sprite that flares when the beam sweeps towards the camera.
import * as THREE from 'three';
import { fetchIRB } from './herobuildings.js';
import { NIGHT } from './city.js';
import { ground } from './ground.js';

const DIR = 'assets/lighthouse/';
const FAR = 320;
export const LIGHTHOUSE = {    // (as tools/lighthouse/lighthouse.py builds it)
  R: 8.9,          // the plinth's skirt (the footprint)
  SKIRT: 12,       // how far the skirt reaches under the plinth's top
  TOWER: 6.9,      // the base drum's radius (to its cornice), for the collision
  TOP: 65,         // the lightning rod's tip over the plinth
  LENS: 55.5,      // the lamp's height over the plinth
};
const BEAM = { L: 900, R0: 1.1, R1: 66, TURN: 14 };   // the beam's length and its radius at the lens and at its end (m), seconds a turn

function texture(name, srgb) {
  const t = new THREE.TextureLoader().load(name);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const glow = (m, key, expr) => {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = NIGHT;
    sh.fragmentShader = 'uniform float uNight;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\n totalEmissiveRadiance += ${expr} * uNight;`);
  };
  m.customProgramCacheKey = () => key;
  return m;
};

/** Resolves once the lighthouse's model is in the scene (it is fetched after the rest): the shaders are built ahead only after it (main.js). */
let arrived = Promise.resolve();
export const lighthouseLoaded = () => arrived;

/** The model's materials, in the exporter's order: 0 painted plates, 1 dressed stone, 2 iron and brass, 3 the lantern's glass, 4 the lens
 *  and lamp, 5 the small windows. The plates carry the generated paint textures (tools/lighthouse/textures_lh.py): the detail map times the
 *  vertex colour (the paint), then the mask's rust, chipped primer and grime mixed over whatever the paint is. The stone borrows the bay
 *  bridge's block texture. */
function materials() {
  const B = 'assets/baybridge/';
  const block = [texture(B + 'bridge_block_diff.jpg', true), texture(B + 'bridge_block_nor.jpg', false)];
  const plate = [texture(DIR + 'plate_diff.jpg', true), texture(DIR + 'plate_nor.jpg', false), texture(DIR + 'plate_mask.jpg', false)];
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, map: plate[0], normalMap: plate[1], normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.58, metalness: 0, side: THREE.DoubleSide });
  paint.onBeforeCompile = (sh) => {
    sh.uniforms.uMask = { value: plate[2] };
    sh.fragmentShader = 'uniform sampler2D uMask;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wear = texture2D( uMask, vMapUv ).rgb;
        float lum = dot( diffuseColor.rgb, vec3( 0.333 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.045, 0.02 ) * ( 0.7 + 0.6 * lum ), clamp( wear.r * 0.45, 0.0, 1.0 ) );   // rust
        diffuseColor.rgb = mix( diffuseColor.rgb, mix( diffuseColor.rgb, vec3( 0.16, 0.06, 0.04 ), 0.5 ), wear.g * 0.45 );                                          // red-oxide primer in the chips
        diffuseColor.rgb *= 1.0 - 0.3 * wear.b;                                                                                        // grime`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp( roughnessFactor + 0.25 * max( wear.r, wear.g ), 0.0, 1.0 );`);
  };
  paint.customProgramCacheKey = () => 'lighthouse plates';
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, map: block[0], normalMap: block[1], roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  const iron = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide });
  const glass = glow(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28,
    depthWrite: false, side: THREE.DoubleSide }), 'lighthouse glass', 'vec3( 1.0, 0.78, 0.5 ) * 0.35');
  const lens = glow(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0, emissive: 0xffe0b0, emissiveIntensity: 0.08 }),
    'lighthouse lens', 'vec3( 1.0, 0.82, 0.55 ) * 7.0');
  const win = glow(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0, side: THREE.DoubleSide }), 'lighthouse window', 'vec3( 1.0, 0.62, 0.3 ) * 1.6');
  return [paint, stone, iron, glass, lens, win];
}

/** Which way the sea lies from (x, z) at the lantern: 72 bearings (bearing b points along (sin b, cos b)), 1 over the water, 0 over the land,
 *  softened at the arc's ends. A bearing is seaward when the water starts within 280 m of the tower and a third of the first 600 m is water;
 *  gaps of up to 40 degrees between seaward bearings (a pier, a spit, the far shore of a narrow channel) are filled so the sweep is unbroken,
 *  and only the widest arc is kept. */
export function seaMask(x, z) {
  const N = 72, raw = new Float32Array(N), m = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const b = (i / N) * Math.PI * 2, sx = Math.sin(b), sz = Math.cos(b);
    let first = Infinity, wet = 0, n = 0;
    for (let r = 12; r <= 600; r += 8) {
      const w = ground.y(x + sx * r, z + sz * r) < 0;
      n++; if (w) { wet++; if (first === Infinity) first = r; }
    }
    raw[i] = first < 280 && wet / n > 0.3 ? 1 : 0;
  }
  const fill = raw.slice();
  for (let i = 0; i < N; i++) if (raw[i] && !raw[(i + 1) % N]) {
    let j = 1; while (j <= 9 && !raw[(i + j) % N]) j++;
    if (j <= 9) for (let k = 1; k < j; k++) fill[(i + k) % N] = 1;
  }
  // only the widest seaward arc lights (a stray bearing or two over a creek stays dark)
  let best = -1, bestLen = 0;
  for (let i = 0; i < N; i++) if (fill[i] && !fill[(i + N - 1) % N]) { let n = 0; while (n < N && fill[(i + n) % N]) n++; if (n > bestLen) { bestLen = n; best = i; } }
  const arc = new Float32Array(N);
  if (best < 0 && fill[0]) arc.fill(1); else for (let k = 0; k < bestLen; k++) arc[(best + k) % N] = 1;
  for (let i = 0; i < N; i++) m[i] = (arc[(i + N - 1) % N] + 2 * arc[i] + arc[(i + 1) % N]) / 4;
  return m;
}
const maskAt = (m, b) => {
  const N = m.length, f = ((((b / (Math.PI * 2)) % 1) + 1) % 1) * N, i = Math.floor(f), t = f - i;
  return m[i % N] * (1 - t) + m[(i + 1) % N] * t;
};

function beamMesh() {
  const { L, R0, R1 } = BEAM;
  const g = new THREE.CylinderGeometry(R1, R0, L, 40, 24, true).translate(0, L / 2, 0).rotateZ(-Math.PI / 2);   // along +x from the lens
  const mat = new THREE.ShaderMaterial({
    uniforms: { uI: { value: 0 }, uL: { value: L } },
    vertexShader: `
      uniform float uL; varying float vT; varying vec3 vN; varying vec3 vV;
      void main() {
        vT = position.x / uL;
        vec4 mv = modelViewMatrix * vec4( position, 1.0 );
        vN = normalize( normalMatrix * normal ); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uI; varying float vT; varying vec3 vN; varying vec3 vV;
      void main() {
        float edge = min( abs( dot( normalize( vN ), normalize( vV ) ) ), 1.0 );   // bright down the middle of the shaft, soft at its sides
        float a = uI * pow( edge, 1.6 ) * pow( clamp( 1.0 - vT, 0.0, 1.0 ), 2.8 ) * smoothstep( 0.0, 0.012, vT ) * ( 1.0 + 0.8 * exp( -vT * 40.0 ) ); // a soft haze of light, thin enough to see the night through
        gl_FragColor = vec4( vec3( 1.0, 0.86, 0.62 ) * a, 1.0 );
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
  });
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.renderOrder = 5;
  m.name = 'lighthouse beam';
  return m;
}

function flareSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,245,220,1)'); gr.addColorStop(0.12, 'rgba(255,215,150,0.85)'); gr.addColorStop(0.4, 'rgba(255,170,80,0.18)'); gr.addColorStop(1, 'rgba(255,150,60,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, transparent: true,
    depthWrite: false, opacity: 0, fog: false }));
  s.name = 'lighthouse flare'; s.renderOrder = 6;
  return s;
}

/** Stands the lighthouse near (x, z) on the flattest ground, its door facing up the hill; adds its collision to `grid`.
 *  Returns { y, bulbs } at once (the model loads asynchronously). */
export function addLighthouse(scene, grid, x, z) {
  // the flattest ground within 16 m (the headland falls away to the water): the plinth's top a little under its highest point, the skirt
  // (SKIRT m of dressed stone) reaching down the slope
  const spread = (px, pz) => {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k <= 12; k++) for (const r of k ? [3.5, LIGHTHOUSE.R - 0.4] : [0]) {
      const a = (k / 12) * Math.PI * 2, h = ground.y(px + Math.cos(a) * r, pz + Math.sin(a) * r);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    return { lo, hi };
  };
  let best = { x, z, ...spread(x, z) };
  for (let r = 4; r <= 16; r += 4) for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, s = spread(px, pz);
    if (s.lo > 1 && s.hi - s.lo < best.hi - best.lo - 0.5) best = { x: px, z: pz, ...s };
  }
  x = best.x; z = best.z;
  const y = Math.max(best.lo + 0.3, best.hi - Math.min(1.2, (best.hi - best.lo) * 0.25));
  const mask = seaMask(x, z);
  // the door towards the highest ground at the plinth's edge, where the steps meet the hill (bearing b: along (sin b, cos b))
  let door = 0, top = -Infinity;
  for (let k = 0; k < 36; k++) {
    const b = (k / 36) * Math.PI * 2, h = ground.y(x + Math.sin(b) * (LIGHTHOUSE.R + 1.5), z + Math.cos(b) * (LIGHTHOUSE.R + 1.5));
    if (h > top) { top = h; door = b; }
  }
  // the base drum's collision, an octagon round it: four strips across it, 45 degrees apart, each as wide as one face (one square's
  // corners would stick out 3 m, and two crossed squares make a star)
  for (let i = 0; i < 4; i++) grid.add({ cx: x, cz: z, hx: LIGHTHOUSE.TOWER, hz: LIGHTHOUSE.TOWER * Math.tan(Math.PI / 8), a: i * Math.PI / 4, h: y + LIGHTHOUSE.TOP });

  const root = new THREE.Group();
  root.name = 'lighthouse';
  root.position.set(x, y, z);
  scene.add(root);
  const beam = beamMesh(), flare = flareSprite(), lensY = LIGHTHOUSE.LENS;
  beam.position.set(0, lensY, 0); flare.position.set(0, lensY, 0);
  root.add(beam, flare);
  const dir = new THREE.Vector3(), to = new THREE.Vector3(), lensW = new THREE.Vector3(x, y + lensY, z);
  // (pow() of a negative number is NaN, which draws black: 1 - vT dips a hair below 0 at the cone's far rim, 900 m out, and drew a
  // thin dark ring that swept round the sky, so it is clamped.) While the beam is dark, and in any pass that draws it with another
  // material, the beam and the flare are shrunk to nothing (three.js takes the model-view matrix from matrixWorld after onBeforeRender).
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  flare.onBeforeRender = (renderer, sc, camera, geo, material) => {
    if (material !== flare.material || flare.material.opacity < 0.002) flare.matrixWorld.copy(ZERO); else flare.updateMatrixWorld();
  };
  beam.onBeforeRender = (renderer, sc, camera, geo, material) => {
    if (material !== beam.material) { beam.matrixWorld.copy(ZERO); return; }
    const n = NIGHT.value;
    const b = ((performance.now() / 1000) / BEAM.TURN) * Math.PI * 2;      // the bearing the beam points to
    beam.rotation.y = b - Math.PI / 2;                                    // (+x of the beam onto (sin b, cos b))
    const s = maskAt(mask, b);
    beam.material.uniforms.uI.value = 0.1 * n * s;
    beam.updateMatrixWorld();
    if (n * s < 0.002) beam.matrixWorld.copy(ZERO);
    dir.set(Math.sin(b), 0, Math.cos(b));
    to.copy(camera.position).sub(lensW);
    const d = to.length(); to.divideScalar(d || 1);
    const face = Math.max(0, dir.dot(to));
    flare.material.opacity = n * (0.35 + 0.65 * s * Math.pow(face, 6));
    const k = THREE.MathUtils.clamp(d / 60, 1, 18);                       // the flare keeps a visible size far off
    flare.scale.setScalar((4 + 10 * s * Math.pow(face, 6)) * k * 0.6);
  };

  arrived = fetchIRB(DIR + 'lighthouse.irb').then((near) => fetchIRB(DIR + 'lighthouse_far.irb').then((far) => [near, far])).then(([near, far]) => {
    const mats = materials(), lod = new THREE.LOD();
    for (const [g, dd] of [[near, 0], [far, FAR]]) {
      const m = new THREE.Mesh(g, mats);
      m.castShadow = m.receiveShadow = true;
      m.name = 'lighthouse';
      lod.addLevel(m, dd);
    }
    lod.rotation.y = door;
    lod.name = 'lighthouse';
    root.add(lod);
  }).catch((e) => console.warn('lighthouse: not loaded,', e));
  return { y, root, mask, lens: [x, z, y + lensY] };
}
