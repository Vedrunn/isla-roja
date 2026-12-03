// Cascaded shadow maps for the sun (three.js CSM addon): sharp shadows at the player's feet and shadows out to a couple of hundred metres,
// instead of one 110 m box. The sun light itself (main.js) is switched off while the cascades are on; each cascade is a directional light of the
// sun's colour and strength, and every lit material is told which cascade a pixel falls in.
//
// Three things the stock addon leaves to the game:
// - Materials. CSM swaps the lights chunks for every shader, so every lit material has to be set up for it, or it would get every cascade's light
//   at full strength. setupMaterial() would overwrite the hooks some materials already have (the tinted facades, the terrain, the people), so the
//   patch here wraps them instead and keeps each program's cache key apart. Materials are patched the first time they are drawn (a hook on
//   Mesh.prototype.onBeforeRender, before the program is chosen), which also covers cars, people and wrecks made later.
// - Stability. The cascades are snapped to whole texels by the addon; the sun's direction is moved in small steps (not every frame), so
//   shadow edges do not crawl as the clock turns.
// - Cost. The far cascades draw only big casters (layer BIG: buildings, walls, trees, large props), so traffic and people are drawn into the
//   near cascades only. The city's instanced details (lamps, poles, trees, benches...) are each one mesh spread over the whole city, which every
//   cascade would draw in full: they get shadow-only copies cut into 100 m tiles (layer SHADOW, which the main camera does not see), so a
//   cascade draws only the tiles it covers. The originals still draw the picture, in one call each.
import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';

export const BIG = 5;                // layer for casters drawn into the far cascades
export const SHADOW = 6;             // layer for shadow-only copies (drawn by the shadow cameras, never by the main camera)
const BIG_RADIUS = 3.5;              // metres: a caster at least this big counts as BIG
const SPREAD = 250, TILE = 100;      // instanced meshes wider than SPREAD metres get shadow copies in TILE-metre tiles
const STEP = THREE.MathUtils.degToRad(0.15); // the sun's direction is moved when it has turned this far
const MIN_SUN_Y = 0.12;              // the shadow light stays ~7° above the horizon (long evening shadows, but inside the cascades)
const LIGHT_FAR = 900, MARGIN = 260; // light-space depth range, and how far behind a cascade casters are looked for (tall buildings, low sun)
const DEPTH_BIAS = 0.035;            // metres, turned into the shadow camera's normalised depth

// per graphics level: the number of cascades, map size, and where each cascade ends (metres from the camera)
export const SHADOW_LEVELS = {
  medium: { cascades: 3, size: 1024, splits: [18, 60, 170], near: 2 },
  high: { cascades: 4, size: 2048, splits: [14, 40, 110, 260], near: 2 },
  ultra: { cascades: 4, size: 3072, splits: [12, 36, 110, 320], near: 3 },
};

const LIT = (m) => m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial;
const DEFAULT_KEY = THREE.Material.prototype.customProgramCacheKey;
const V = new THREE.Vector3(), M = new THREE.Matrix4();

export class Shadows {
  constructor(renderer, scene, camera, sun) {
    Object.assign(this, { r: renderer, scene, camera, sun });
    this.csm = null; this.level = null; this.dir = new THREE.Vector3(-0.5, -0.77, -0.38).normalize();
    this.view = { fov: 0, aspect: 0, near: 0 };
    // one set of uniforms shared by every patched shader: updating them here updates them all
    this.U = { cascades: { value: [] }, near: { value: camera.near }, far: { value: 1 } };
    this.patched = new WeakMap(); // material -> the cascade setup it was patched for
    this.big = new WeakSet(); this.frame = 0;
    // three.js picks shadow casters by the MAIN camera's layers, so each light's map is rendered on its own with the main camera's layers set
    // from that light's userData.layers (a mask, or minus the bits to add to the camera's own), then put back
    const map = renderer.shadowMap, render = map.render.bind(map), one = [];
    map.render = (lights, scene, cam) => {
      if (!lights.some((l) => l.userData.layers !== undefined)) return render(lights, scene, cam);
      const mask = cam.layers.mask;
      for (const l of lights) { one[0] = l; const v = l.userData.layers; cam.layers.mask = v === undefined ? mask : v < 0 ? mask | -v : v; render(one, scene, cam); }
      cam.layers.mask = mask;
    };
    const self = this, before = THREE.Mesh.prototype.onBeforeRender;
    THREE.Mesh.prototype.onBeforeRender = function (r, s, c, g, material) {
      if (self.csm && material && self.patched.get(material) !== self.key && LIT(material)) self.patch(material);
      before.call(this, r, s, c, g, material);
    };
  }

  get on() { return !!this.csm; }

  /** Turns the cascades on for a graphics level ('medium', 'high', 'ultra') or off (anything else: no sun shadows). */
  apply(name) {
    const L = SHADOW_LEVELS[name] || null;
    if (this.csm && L && this.level === L) return;
    this.off();
    this.level = L;
    if (!L) return;
    const far = L.splits.at(-1);
    this.csm = new CSM({
      camera: this.camera, parent: this.scene, cascades: L.cascades, maxFar: far, mode: 'custom', shadowMapSize: L.size,
      lightDirection: this.dir.clone(), lightIntensity: this.sun.intensity, lightNear: 1, lightFar: LIGHT_FAR, lightMargin: MARGIN,
      customSplitsCallback: (n, near, f, out) => { for (const s of L.splits) out.push(Math.min(1, s / f)); },
    });
    this.csm.fade = true; // neighbouring cascades are blended, no seam where one ends
    this.key = `${L.cascades}|fade`;
    this.csm.lights.forEach((l, i) => {
      l.shadow.bias = -DEPTH_BIAS / LIGHT_FAR;
      l.userData.layers = i >= L.near ? 1 << BIG : -(1 << SHADOW); // far cascades: big casters only; near ones: what the camera sees, plus the tiles (negative: added)
    });
    this.sun.visible = false; // the cascades are the sun now
    this.csm.updateFrustums(); this.sizes(); this.uniforms();
    this.view.fov = -1; this.frame = 0;
  }

  off() {
    if (!this.csm) return;
    for (const l of this.csm.lights) l.shadow.dispose();
    this.csm.remove(); this.csm = null; this.key = null;
    this.sun.visible = true;
  }

  /** Each cascade's normal offset follows its texel size, so near shadows stay tight and far ones free of acne. */
  sizes() {
    for (const l of this.csm.lights) {
      const c = l.shadow.camera, texel = (c.right - c.left) / this.level.size;
      l.shadow.normalBias = Math.max(0.02, texel * 1.4);
    }
  }

  uniforms() {
    const U = this.U, csm = this.csm;
    csm.getExtendedBreaks(U.cascades.value);
    U.near.value = this.camera.near; U.far.value = Math.min(this.camera.far, csm.maxFar);
  }

  /** Sets a material up for the cascades, keeping its own compile hook and a cache key of its own. */
  patch(m) {
    const csm = this.csm, U = this.U;
    m.defines = m.defines || {};
    m.defines.USE_CSM = 1; m.defines.CSM_CASCADES = csm.cascades;
    if (csm.fade) m.defines.CSM_FADE = ''; else delete m.defines.CSM_FADE;
    if (!this.patched.has(m)) {
      const before = m.onBeforeCompile, beforeKey = m.customProgramCacheKey;
      // the default cache key is the hook's source text: keep the original hook's, or every patched material would look alike
      const base = beforeKey === DEFAULT_KEY ? before.toString() : null;
      m.onBeforeCompile = function (shader, renderer) {
        before.call(this, shader, renderer);
        shader.uniforms.CSM_cascades = U.cascades; shader.uniforms.cameraNear = U.near; shader.uniforms.shadowFar = U.far;
      };
      m.customProgramCacheKey = function () { return (base ?? beforeKey.call(this)) + '#csm'; };
    }
    this.patched.set(m, this.key);
    m.needsUpdate = true;
  }

  /** Big casters join layer BIG, city-wide instanced meshes get tiled shadow copies (looked at a few times a second, each object once). */
  tagBig() {
    const spread = [];
    this.scene.traverse((o) => {
      if (!(o.isMesh && o.castShadow) || this.big.has(o)) return;
      this.big.add(o);
      const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      let r = g.boundingSphere.radius * o.getWorldScale(V).x;
      if (o.isInstancedMesh) {
        if (o.count) { o.getMatrixAt(0, M); r *= M.getMaxScaleOnAxis(); } // one instance's size, not the whole set's
        if (!o.boundingSphere) o.computeBoundingSphere();
        if (o.parent === this.scene && o.boundingSphere.radius > SPREAD) spread.push([o, r >= BIG_RADIUS]);
      }
      if (r >= BIG_RADIUS) o.layers.enable(BIG);
    });
    for (const [o, big] of spread) this.tile(o, big);
  }

  /** Shadow-only copies of a city-wide instanced mesh, one per tile; the mesh itself stops casting. */
  tile(o, big) {
    const tiles = new Map();
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, M); const k = `${Math.floor(M.elements[12] / TILE)},${Math.floor(M.elements[14] / TILE)}`;
      (tiles.get(k) || tiles.set(k, []).get(k)).push(i);
    }
    for (const list of tiles.values()) {
      const t = new THREE.InstancedMesh(o.geometry, o.material, list.length);
      t.customDepthMaterial = o.customDepthMaterial; t.customDistanceMaterial = o.customDistanceMaterial; // (trees: shadows that sway with them)
      list.forEach((i, j) => { o.getMatrixAt(i, M); t.setMatrixAt(j, M); });
      t.position.copy(o.position); t.quaternion.copy(o.quaternion); t.scale.copy(o.scale);
      t.castShadow = true; t.receiveShadow = false; t.layers.set(SHADOW); if (big) t.layers.enable(BIG);
      t.computeBoundingSphere(); t.name = 'shadow tile'; this.big.add(t); this.scene.add(t);
    }
    o.castShadow = false;
  }

  /** Once a frame, before rendering: follows the camera, the sun's direction, colour and strength. `sunVec` points at the sun. */
  update(sunVec) {
    const csm = this.csm;
    if (!csm) return;
    const cam = this.camera, v = this.view;
    if (cam.fov !== v.fov || cam.aspect !== v.aspect || cam.near !== v.near) { // resize, aiming, the rifle scope
      v.fov = cam.fov; v.aspect = cam.aspect; v.near = cam.near;
      csm.updateFrustums(); this.sizes(); this.uniforms();
    }
    if (sunVec) {
      V.copy(sunVec); V.y = Math.max(V.y, MIN_SUN_Y); V.normalize().negate(); // from the sun towards the ground
      if (V.angleTo(csm.lightDirection) > STEP) csm.lightDirection.copy(V);
    }
    const sun = this.sun, lit = sun.intensity > 0.01;
    for (const l of csm.lights) { l.color.copy(sun.color); l.intensity = sun.intensity; l.shadow.autoUpdate = lit; }
    if (this.frame++ % 30 === 0) this.tagBig();
    cam.updateMatrixWorld(); // this frame's camera, not last frame's: no lag at speed
    csm.update();
  }
}
