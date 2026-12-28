// Graphics: quality presets (with an automatic mode) and the player's own overrides of each option, post-processing, sun shadow framing,
// render resolution and dynamic resolution, the performance overlay and UI scaling. Everything that decides how the game looks lives here;
// the settings themselves are kept by prefs.js (the settings screen is settingsmenu.js).
import { setLoadRadius, warmingShaders } from './streaming.js';
import * as THREE from 'three';
import { PostFX } from './postfx.js';
import { Shadows, sunMaps } from './shadows.js';
import { installHaze, Weather } from './atmosphere.js';
import { Smog } from './smog.js';
import { setStoneQuality } from './stone.js';
import { setHexQuality } from './roads.js';
import { setLampCap } from './lampfield.js';
import { warmWrecks } from './wreck.js';
import { setTreeLod, setLeafDensity } from './foliage.js';
import { PerfMode, LADDER } from './perfmode.js';
import { store } from './prefs.js';
import { Input, keyName } from './input.js';
import { withParked, view } from './viewcull.js';
import { ground } from './ground.js';
import { flushMarks } from './physics/marks.js';
import { limitedBy, Hitches, UNPLAYABLE_FPS } from './framelimit.js';

// the height and salt haze goes into three.js's fog chunks here, at load, before any shader is compiled (?nohaze: without, for testing)
if (!new URLSearchParams(location.search).has('nohaze')) attempt(() => installHaze());

// The post chain (postfx.js) runs at every level the graphics card allows; the levels choose which passes and how sharp they are.
// bloom: strength (0 = off), bloomScale: its resolution, ao: ambient occlusion and aoScale its resolution, msaa: samples on the scene.
// shadow: sun shadows (shadows.js picks the cascades for the level; `shadow` and `range` size the single map used when cascades are unavailable).
// Each level's own choice of every option is in prefs.js (`gfx`); compose() turns the choices in use into these fields.
export const PRESETS = {
  low: { name: 'LOW', pixel: 1, shadow: 0, range: 45, far: 300, traffic: 14, bloom: 0, ao: false, msaa: 0, grain: 0.018 },
  medium: { name: 'MEDIUM', pixel: 1.25, shadow: 1024, range: 55, far: 380, traffic: 24, bloom: 0.35, bloomScale: 0.5, ao: true, aoScale: 0.5, msaa: 0 },
  high: { name: 'HIGH', pixel: 1.75, shadow: 2048, range: 70, far: 430, traffic: 32, bloom: 0.4, bloomScale: 1, ao: true, aoScale: 0.5, msaa: 0 },
  ultra: { name: 'ULTRA', pixel: 2, shadow: 4096, range: 85, far: 520, traffic: 40, bloom: 0.45, bloomScale: 1, ao: true, aoScale: 1, msaa: 4 },
};
const LEVELS = ['low', 'medium', 'high', 'ultra'];
const RADIUS = { near: 250, medium: 400, far: 600, vfar: 900, extreme: 1400, island: 0 };   // the render distance: how many metres round the player the world is drawn (streaming.js); 0 = all of it
const GRASS = { low: 12, medium: 20, high: 26, ultra: 32, max: 40 };
const TRAFFIC = { low: 14, medium: 24, high: 32, ultra: 40, max: 50 };
const SHADOW_MAP = { off: 0, low: 1024, medium: 1024, high: 2048, ultra: 4096 };
const LADDER_LEN = LADDER.length;
const PARTICLES = { full: 1, medium: 0.65, low: 0.35 };   // the share of smoke, sparks, blood spray and leaves made (fx.js, foliage.js)
const TREE_LOD = { close: 45, normal: 75, far: 110 };  // metres a tree keeps its full wood (foliage.js)
const LAMP_CAP = { low: 12, medium: 16, high: 24, ultra: 32 }; // max street lamps shading the world at night (lampfield.js)
const SLOW_MS = 27;        // average frame time that counts as too slow for the automatic level (about 37 fps)
const WINDOW_MS = 2500;    // how long each measurement lasts
// Dynamic resolution: the level's effects, textures and distances stay as they are; when frames take longer than the target allows, the
// picture is drawn with fewer pixels (scaled up to the screen), and they are given back when there is time to spare.
const RES_STEPS = [1, 0.9, 0.8, 0.7, 0.6, 0.5]; // share of the pixel density (0.5: half as many pixels across and down)
const RES_WINDOW = 700;    // ms of frames per verdict
const RES_UP_WAIT = 3000;  // ms of holding the target before trying a step up; doubled each time a try fails (up to a minute)

const CSS = `
#topright, #minimap-wrap, #route-info, #gauge, #prompt, #toasts { zoom: var(--ui, 1); } /* the mission card and weapon panel sit inside #topright, which scales them */
#fps { position: fixed; left: 50%; bottom: 8px; transform: translateX(-50%); z-index: 5; white-space: nowrap; font: 12px monospace; color: #9f9; background: rgba(0,0,0,.65); padding: 3px 7px; pointer-events: none; }
#lookhint { position: fixed; left: 50%; top: 10px; transform: translateX(-50%); z-index: 3; font: 600 13px var(--display); letter-spacing: 2px; white-space: nowrap;
  color: var(--parch); background: linear-gradient(90deg, rgba(10,7,4,0), rgba(10,7,4,.55) 20%, rgba(10,7,4,.55) 80%, rgba(10,7,4,0)); padding: 4px 36px; text-shadow: 0 1px 2px #000; pointer-events: none; }
#gfxnote { position: fixed; left: 50%; top: 16px; transform: translateX(-50%); z-index: 60; width: min(620px, 92vw); box-sizing: border-box; padding: 12px 18px; cursor: pointer; font: 15px/1.4 system-ui, sans-serif; color: #f4ead6; background: rgba(20,12,8,.93); border-left: 4px solid #d8452e; }
#gfxnote b { display: block; margin-bottom: 4px; letter-spacing: .5px; }
`;

// the pause card's list of controls: [actions, what they do] (the keys come from the player's bindings)
/** The pause menu's controls, in groups (the keys are the player's own, from the bindings). */
const HELP = [
  ['ON FOOT', [[['forward', 'left', 'back', 'right'], 'move / drive', 'wasd'], [['sprint'], 'run'], [['jump', 'handbrake'], 'jump · handbrake'], [['crouch'], 'crouch']]],
  ['COMBAT', [[['aim', 'fire'], 'aim · shoot · machete'], [['wheel'], 'weapons (1-8)'], [['reload'], 'reload']]],
  ['DRIVING', [[['interact'], 'get in / out of a car'], [['shiftUp', 'shiftDown'], 'gears'], [['resetCar'], 'reset car']]],
  ['MAP & SOUND', [[['map'], 'city map'], [['camera'], 'camera distance'], [['mute'], 'mute'], [['fps'], 'performance overlay']]],
];
/** A mouse button as a small mouse with that button lit (left, middle or right), else null. */
const MOUSE = { Mouse0: 'l', Mouse1: 'm', Mouse2: 'r' };
const mouseIcon = (code) => {
  const b = MOUSE[code]; if (!b) return null;
  const lit = b === 'l' ? 'M12 2.6C8.3 2.9 6 5.6 6 9.4V11h6z' : b === 'r' ? 'M12 2.6c3.7.3 6 3 6 6.8V11h-6z' : 'M11 4.5h2v5h-2z';
  return `<svg viewBox="0 0 24 30" aria-hidden="true"><rect x="6" y="2.6" width="12" height="24.8" rx="6" class="mb"/><path d="M6 11h12M12 2.6V11" class="ml"/><path d="${lit}" class="mlit"/></svg>`;
};

function attempt(fn, fallback = null) { try { return fn(); } catch (e) { console.warn(e); return fallback; } }
const TITLE_TARGET = new THREE.Vector3(150, 0, -80); // where the main menu's camera looks (main.js titleCam)

export class Graphics {
  constructor(G, renderer, camera, sun, scene) {
    Object.assign(this, { g: G, r: renderer, camera, sun, scene });
    this.fx = attempt(() => PostFX.create(renderer, scene, camera));
    if (new URLSearchParams(location.search).has('nopost')) this.fx = null; // testing: straight to the screen
    this.shadows = new URLSearchParams(location.search).has('nocsm') ? null : attempt(() => new Shadows(renderer, scene, camera, sun)); // ?nocsm: the old single map
    if (!this.shadows) sunMaps(renderer); // (the one map is read as the cascades' are)
    // what lights the air (volumetric.js): the sun's cascades while they are being drawn, the lamps and the headlights after dark
    if (this.fx) this.fx.air.light = () => { const c = this.g.clock, s = this.shadows; return c && { csm: s?.csm, on: !!s?.csm && renderer.shadowMap.enabled && sun.intensity > 0.01, sun, real: c.lampLights, lamps: c.lamps, hour: c.hour }; };
    this.weather = attempt(() => new Weather(G, scene, camera, sun)); // showers, wet streets, the wind in the trees (atmosphere.js)
    // the smog and the dust over all of it (smog.js; ?nosmog: without, for testing)
    this.smog = new URLSearchParams(location.search).has('nosmog') ? null : attempt(() => new Smog(this, scene, camera, this.fx?.smog));
    if (this.fx) this.fx.smog.enabled = !!this.smog;
    this.pm = new PerfMode(this); // the performance presets, the adaptive governor and the frame monitor (perfmode.js); compose() below asks it for every option
    const forced = new URLSearchParams(location.search).get('gfx');
    this.forced = forced && PRESETS[forced] ? forced : null; // a ?gfx=... link pins the quality (used for testing)
    this.choice = this.forced || store.get('gfxPreset');
    this.auto = this.choice === 'auto';
    this.name = this.auto ? (this.pm.info.software ? 'low' : 'medium') : this.choice; // auto starts in the middle (at the bottom with no graphics card) and only ever steps down when the game is slow
    this.last = performance.now(); this.acc = 0; this.n = 0; this.slow = 0; this.hold = 0;
    this.fps = 60; this.fpsT = 0; this.perf = 'off';
    this.hitches = new Hitches(); this.skip = false; this.crawl = 0; this.rescued = false;
    this.res = 0; this.resAcc = 0; this.resN = 0; this.resHold = 0; this.resGood = 0; this.resBack = 0; this.resWait = RES_UP_WAIT; this.resTry = false;
    this.maxSamples = renderer.capabilities.maxSamples || 4;
    this.maxAniso = renderer.capabilities.getMaxAnisotropy?.() || 1;
    renderer.info.autoReset = false; // the post-processing passes would otherwise hide most of the draw calls

    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    this.fpsEl = Object.assign(document.createElement('div'), { id: 'fps' }); this.fpsEl.classList.add('hidden');
    this.hintEl = Object.assign(document.createElement('div'), { id: 'lookhint', textContent: 'CLICK TO LOOK AROUND' }); this.hintEl.classList.add('hidden');
    document.body.append(this.fpsEl, this.hintEl);
    this.buildHelp();
    // no graphics card at work: the processor draws the picture, a few frames a second at best, and no setting makes up for that. Say so, and how to put it right
    if (this.pm.info.software && !this.forced) this.note('YOUR GRAPHICS CARD IS NOT BEING USED', 'The browser is drawing the game without it, so it will be very slow. In the browser\'s settings, search for "graphics acceleration" (or "hardware acceleration"), turn it on and restart the browser.', 60000);

    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.fpsEl.textContent = 'The graphics card reset. Reload the page to carry on.'; this.fpsEl.classList.remove('hidden');
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());
    this.apply(this.name);
    this.resize();
  }

  /** The performance overlay: 'off', 'fps' or 'detailed' (the settings screen, or F3). */
  setPerf(mode) { this.perf = mode; this.pm.want('overlay', mode === 'detailed'); this.fpsEl.classList.toggle('hidden', mode === 'off'); this.fpsT = 1e9; }
  get showFps() { return this.perf !== 'off'; }

  get preset() { return this.p || PRESETS[this.name]; }
  /** The frame rate the game is held to: the dynamic resolution target, or the frame-rate limit when that is lower. */
  targetFps() { const cap = store.get('fpsLimit'), t = store.get('dynTarget'); return cap && cap < t ? cap : t; }
  /** How many cars of traffic to keep around the player. */
  get traffic() { return this.preset.traffic; }
  /** The brightness setting, in stops; the clock applies it with its own exposure (daynight.js). */
  get ev() { return store.get('brightness'); }

  /** The level's preset with the player's own choices on top (prefs.js keeps them; null means "as the level has it"). */
  compose(name) {
    const p = { ...PRESETS[name] }, e = (id) => this.pm.eff(id, name); // (the adaptive governor may hold an option below the player's choice: perfmode.js)
    const sh = e('shadowQ');
    p.shadowLevel = sh; p.shadow = SHADOW_MAP[sh] ?? 0; if (sh === 'low') p.range = 55;
    const ao = e('aoQ'); p.ao = ao !== 'off'; p.aoScale = ao === 'full' ? 1 : 0.5;
    p.ssr = e('ssrQ') === 'on'; p.air = e('airQ') === 'on';
    const aa = e('aaQ'); p.smaa = aa !== 'off'; p.msaa = Math.min(this.maxSamples, { msaa2: 2, msaa4: 4, msaa8: 8 }[aa] || 0);
    p.radius = RADIUS[e('viewDist')] ?? 400;
    p.grass = GRASS[e('grassQ')] ?? 26;
    p.surface = e('surfaceQ');
    const bl = e('bloomQ'); p.bloom = bl === 'off' ? 0 : (PRESETS[name].bloom || 0.4); p.bloomScale = bl === 'low' ? 0.5 : 1;
    p.traffic = TRAFFIC.medium; // (traffic density is no setting: always Medium)
    p.aniso = e('anisoQ');
    p.shadowDist = e('shadowDist'); p.shadowRate = e('shadowRate');
    p.particles = PARTICLES[e('particleQ')] ?? 1; p.treeLod = TREE_LOD[e('treeLodQ')] ?? 75;
    return p;
  }

  /** The haze: it closes in at the render distance (streaming.js: nothing is drawn beyond it); with the whole island drawn it is the haze of the far hills. */
  setFog(p = this.preset) {
    const R = p.radius, fog = this.scene.fog;
    if (R) { fog.near = R * 0.4; fog.far = R * 1.12; }
    else { fog.near = 300; fog.far = 2400; }   // the whole island: the haze of the far hills
    // The camera sees no further than the haze: past fog.far everything is the fog's colour (the fog is linear in view depth, as the far plane
    // is), so nothing there is worth a draw. three.js leaves out whatever lies past the far plane, which makes the render distance hold for
    // everything at once (parked aircraft, vehicles, the bridge, landmarks), not only for what streams itself. What ignores the fog on purpose
    // (the sky, sun, moon, stars, map pins, the lamps' glow at night) is held on the far plane instead of cut (streaming.js).
    const far = Math.round(fog.far + 15), cam = this.camera;
    if (cam.far !== far) { cam.far = far; cam.updateProjectionMatrix(); }
  }

  /** Builds a level (with the options in use) and puts it into every system it decides. `keepRes`: the adaptive governor changing a rung, which is not a restart of the dynamic resolution. */
  apply(name, keepRes = false) {
    const { r, sun, scene } = this, p = this.compose(name);
    this.name = name; this.p = p;
    this.g?.city?.grass?.setRange(p.grass); // how far the grass blades reach (grass.js)
    if (!keepRes) { this.res = 0; this.resWait = RES_UP_WAIT; this.resTry = false; this.resGood = 0; this.resBack = 0; } // a new level starts at its full resolution
    r.setPixelRatio(this.pixelRatio(p));
    r.setSize(innerWidth, innerHeight);
    this.shadows?.apply(p.shadow && p.shadowLevel !== 'low' ? p.shadowLevel : null, p.shadowDist, p.shadowRate); // cascades from Medium up (they hide the sun light and stand in for it)
    setStoneQuality(p.surface); // the stone's relief from Medium up, and how far its carved stonework is drawn (stone.js)
    setHexQuality(p.surface); // how much of the ground's blended texture is read (roads.js)
    setLampCap(LAMP_CAP[name] ?? 24); // night street-lamp shader loop cap by preset (lampfield.js)
    this.g?.fx?.setDensity(p.particles); this.g?.carfire?.setDensity(p.particles); setLeafDensity(p.particles); this.smog?.setDensity(p.particles); setTreeLod(p.treeLod); // smoke, sparks, blood and leaves (fx.js, foliage.js); how far trees keep their full wood
    sun.castShadow = p.shadow > 0 && !this.shadows?.on;
    if (sun.castShadow && (sun.shadow.mapSize.x !== p.shadow || this.range !== p.range)) {
      sun.shadow.map?.dispose(); sun.shadow.map = null;
      sun.shadow.mapSize.set(p.shadow, p.shadow); this.range = p.range;
      Object.assign(sun.shadow.camera, { left: -p.range, right: p.range, top: p.range, bottom: -p.range });
      sun.shadow.camera.updateProjectionMatrix();
    }
    setLoadRadius(p.radius); this.setFog(p); // the island has real distances
    this.usePost = !!this.fx;
    const grade = document.getElementById('grade'); if (grade) grade.style.display = this.usePost ? 'none' : '';
    this.fx?.apply(p);
    this.anisotropy(p.aniso);
    this.look();
    this.hold = 2500; this.acc = 0; this.n = 0; this.slow = 0; // ignore the hitch of switching
    this.warm = true; // the burnt-wreck shaders are built again for this level, in the background (render())
    this.g?.menu?.refresh();
  }

  /** Every texture's anisotropic filtering, capped (the authored value is kept to go back to). Re-uploads only the textures that change. */
  anisotropy(choice) {
    const cap = choice === 'native' || !choice ? Infinity : Number(choice);
    if (cap === this.afCap) return;
    this.afCap = cap;
    const seen = new Set();
    this.scene.traverse((o) => {
      const mats = o.material ? [].concat(o.material) : [];
      for (const m of mats) for (const k in m) {
        const t = m[k]; if (!t || !t.isTexture || seen.has(t)) continue;
        seen.add(t); t.userData.af0 ??= t.anisotropy;
        const want = Math.max(1, Math.min(t.userData.af0, cap, this.maxAniso));
        if (t.anisotropy !== want && t.image) { t.anisotropy = want; t.needsUpdate = true; }
      }
    });
  }

  /** Picks a preset (prefs 'gfxPreset' changed: the settings screen, keys 1-5 in the pause menu). */
  choose(choice) {
    if (this.forced) return;
    this.choice = choice; this.auto = choice === 'auto';
    this.apply(this.auto ? this.name : choice);
  }

  /** The picture settings that are uniforms of the post chain: changed at once, no rebuild. Without the chain, a CSS filter does what it can. */
  look() {
    const v = store.v, p = this.preset;
    this.fx?.setLook({
      gamma: v.gamma, contrast: v.contrast, saturation: v.saturation, chroma: v.chromatic / 100, sharpen: v.sharpen / 100,
      grain: (p.grain ?? 0.022) * v.grain / 100, vignette: 0.32 * v.vignette / 100, grade: v.grade / 100,
      cb: { off: 0, protan: 1, deutan: 2, tritan: 3 }[v.colorblind] || 0, cbK: v.cbStrength / 100,
      bloom: (p.bloom || 0) * v.bloomInt / 100, blur: v.motionBlur / 100,
    });
    this.r.domElement.style.filter = this.usePost ? 'none' : `contrast(${v.contrast}) saturate(${v.saturation})`;
  }

  resize() {
    this.fx?.resize();
    const k = Math.min(1.1, Math.max(0.6, innerHeight / 1000)) * (store.get('hudScale') / 100);
    document.documentElement.style.setProperty('--ui', k.toFixed(3));
  }

  /** Frame the sun's shadow around the player, in whole shadow-map texels so shadows do not shimmer. */
  light(P) {
    if (this.shadows?.on) return; // the cascades follow the camera themselves
    const sun = this.sun, texel = (2 * this.preset.range) / (this.preset.shadow || 2048);
    // the sun's direction comes from the day/night clock (a fixed afternoon sun before it exists)
    const dir = (this.dir ??= new THREE.Vector3()).copy(this.g.clock?.lightDir ?? this.fixedDir ?? (this.fixedDir = new THREE.Vector3(-90, 140, 70).normalize()));
    const right = (this.right ??= new THREE.Vector3()).crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
    const up = (this.up ??= new THREE.Vector3()).crossVectors(dir, right);
    const h = ground.y(P.x, P.z); // the box sits on the ground there, not at sea level: the hills stand far higher than it is wide
    const a = Math.round((right.x * P.x + right.z * P.z) / texel) * texel, b = Math.round((up.x * P.x + up.y * h + up.z * P.z) / texel) * texel, c = dir.x * P.x + dir.y * h + dir.z * P.z;
    const x = right.x * a + up.x * b + dir.x * c, y = right.y * a + up.y * b + dir.y * c, z = right.z * a + up.z * b + dir.z * c;
    sun.position.set(x + dir.x * 181, y + dir.y * 181, z + dir.z * 181); sun.target.position.set(x, y, z);
  }

  /** The level's pixel density, times the render resolution, times the dynamic resolution's share. */
  pixelRatio(p = this.preset) { return Math.min(devicePixelRatio, p.pixel) * (store.get('renderScale') / 100) * this.resScale; }
  get resScale() { return store.get('dynRes') ? RES_STEPS[this.res] : 1; }
  /** The size the 3D picture is drawn at for a render resolution (in percent), in pixels: for the settings screen. */
  drawSize(scale = store.get('renderScale')) { const k = Math.min(devicePixelRatio, this.preset.pixel) * scale / 100; return [Math.round(innerWidth * k), Math.round(innerHeight * k)]; }

  /** Render resolution, or dynamic resolution, changed (the settings screen): start again from the full count. */
  setResolution() { this.resWait = RES_UP_WAIT; this.resTry = false; this.resGood = 0; this.resBack = 0; this.setRes(0); }

  setRes(i) {
    this.res = Math.max(0, Math.min(RES_STEPS.length - 1, i));
    this.r.setPixelRatio(this.pixelRatio()); this.fx?.resize();
    this.resHold = 500; this.resAcc = 0; this.resN = 0; // the targets are remade: let that hitch pass before judging again
  }

  /** Dynamic resolution: a verdict on every RES_WINDOW ms of frames. Too slow: fewer pixels at once. Holding the target for a while: one
   *  step back up, kept if it still holds, undone (and tried again only after twice as long) if not. */
  resolution(frame) {
    this.pm.want('dynres', store.get('dynRes')); // (the graphics card's timer: who is slow, below)
    if (!store.get('dynRes')) return;
    if (this.resHold > 0) { this.resHold -= frame; return; }
    if (this.skip) { this.resAcc = 0; this.resN = 0; return; } // a hitch or the tab hidden: no verdict on the graphics
    this.resAcc += frame; this.resN++;
    if (this.resAcc < RES_WINDOW) return;
    const avg = this.resAcc / this.resN; this.resAcc = 0; this.resN = 0;
    // the frame budget: the target's (60 fps: 16.7 ms), or a frame-rate limit's when it is lower (it would read as "too slow" for ever)
    const target = store.get('dynTarget'), cap = store.get('fpsLimit'), ms = 1000 / (cap && cap < target ? cap : target);
    const SLOW = ms * 1.14, FAST = ms * 1.056, last = RES_STEPS.length - 1;
    if (avg > SLOW) {
      this.resGood = 0;
      const by = limitedBy(this.pm.gpuMs, avg);
      if (by !== 'gpu') { // the graphics card is not what is slow: fewer pixels would not shorten the frame
        this.resTry = false;
        if (by === 'other' && this.res > 0 && (this.resBack += RES_WINDOW) >= this.resWait) { this.resBack = 0; this.resTry = true; this.setRes(this.res - 1); } // those given up are given back
        return;
      }
      this.resBack = 0;
      if (this.resTry) { this.resTry = false; this.resWait = Math.min(60000, this.resWait * 2); this.setRes(this.res + 1); return; } // the step up did not hold
      if (this.res < last) this.setRes(avg > ms * 4 ? last : this.res + (avg > ms * 1.7 ? 2 : 1));
      return;
    }
    if (this.resTry) { this.resTry = false; this.resWait = RES_UP_WAIT; } // the step up held
    if (avg > FAST || this.res === 0) { this.resGood = 0; return; }
    if ((this.resGood += RES_WINDOW) >= this.resWait) { this.resGood = 0; this.resTry = true; this.setRes(this.res - 1); }
  }

  /**
   * Build the shader programs of everything in the scene ahead of time, in the background, and the burnt-wreck ones (wreck.js) too. Without this
   * three.js builds a program the first time something is drawn, and on Windows each one costs from half a second to well over a second: the
   * game stood still for seconds when a new kind of thing first came into view, a car blew up, or you walked up to a wreck. Done once the game
   * has loaded and again after every change of graphics level (the shadow cascades are part of every program).
   */
  warmShaders() {
    const { r, scene, camera } = this;
    try {
      withParked(() => this.shadows?.patchAll(scene)); // (normally done the first time a material is drawn: shadows.js)
      // the scene is drawn into the post-processing chain's buffers, not the screen, and three.js builds a slightly different program for each
      // (tone mapping and colour space are done at the end of the chain): build them for the same kind of target
      const prev = r.getRenderTarget();
      if (this.usePost) r.setRenderTarget(this.warmTarget ??= new THREE.WebGLRenderTarget(1, 1));
      // (with what is parked out of view put back for the while, viewcull.js: its programs are wanted the moment it comes into view; and
      // the instanced meshes with nothing to draw yet counted as shown, streaming.js)
      warmingShaders(true);
      try {
        try {
          withParked(() => {
            r.compileAsync(scene, camera).catch(() => {});
            if (!this.drawnAll) { this.drawnAll = true; this.drawAll(); } // (once, under the loading screen)
          });
        } finally { r.setRenderTarget(prev); }
        warmWrecks(r, scene, camera, this.shadows, this.usePost); if (!this.built) this.finishing(); this.built = true; this.buildExtras();
      } finally { warmingShaders(false); }
    } catch (e) { console.warn('shaders not built ahead', e); }
  }

  /** Something that is in no scene yet but may be at any moment (what is under a bonnet, the pieces of a crate): its textures go to the graphics card now, one at a time while nothing else is going on, and its
   *  programs are built with the others, now and at every change of level. Left to the crash it is wanted in, the game would stand still for seconds. Resolves when it can be drawn. */
  ahead(object) {
    (this.extras ??= []).push(object); const maps = new Set(); object.traverse((o) => { for (const m of [].concat(o.material || [])) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (m[k]) maps.add(m[k]); });
    const idle = globalThis.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 400 }) : (f) => setTimeout(f, 60), list = [...maps];
    return new Promise((done) => { const next = () => { const t = list.pop(); if (t) { this.r.initTexture(t); idle(next); } else (this.built ? this.buildExtras([object]) : Promise.resolve()).then(done); }; idle(next); });
  }
  /** A program that is built still has a last step, at its first use, that can take the driver half a second (what went wrong with it? where are its inputs?). Those that are ready are asked here, at most one a frame. */
  finish() {
    const L = this.r.info.programs, seen = (this.finished ??= new WeakSet()); if (L) for (const p of L) if (!seen.has(p) && p.isReady()) { seen.add(p); p.getUniforms(); return true; } return false;
  }
  /** Under the loading screen and the menus one after the other, in play one a frame (render()), but not in a crash or a fall. */
  finishing() { const next = () => setTimeout(next, this.g.state !== 'play' && this.finish() ? 0 : 150); next(); }
  /** The next seconds are a crash's: no change of resolution or level on account of its slow frames, and nothing else that can wait. */
  hush(s = 3) { this.hushed = Math.max(this.hushed || 0, performance.now() + s * 1000); }
  buildExtras(list = this.extras) {
    if (!list?.length) return Promise.resolve(); const { r, scene, camera } = this, g = new THREE.Group(), prev = r.getRenderTarget(), home = list.map((o) => o.parent); for (const o of list) { this.shadows?.patchAll(o); g.add(o); }
    let done = null; try { if (this.usePost) r.setRenderTarget(this.warmTarget ??= new THREE.WebGLRenderTarget(1, 1)); done = r.compileAsync(g, camera, scene).catch(() => {}); } finally { r.setRenderTarget(prev); for (const [i, o] of list.entries()) if (home[i]) home[i].add(o); else o.removeFromParent(); } return Promise.resolve(done);
  }

  /** One frame of everything there is, seen or not, into the warm-up's pixel. compileAsync builds only the picture's programs: the shadow
   *  maps have their own, one for each kind of thing that casts, and a mesh or a texture goes to the graphics card when first drawn. Left
   *  to that, each arrived in the middle of the game, and it stood still for it. */
  drawAll() {
    const { r, scene, camera } = this, hidden = [], culled = [], lods = [], lit = new Set();
    // (not the lights that are off: how many there are is part of every program, and each would be built again for the larger number)
    scene.traverseVisible((o) => { if (o.isLight) lit.add(o); });
    scene.traverse((o) => {
      if (o.isLight) { if (!lit.has(o) && o.visible) { hidden.push([o, true]); o.visible = false; } return; }
      if (!o.visible) { hidden.push([o, false]); o.visible = true; }
      if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } // (so that the shadow maps take it too, wherever it stands)
      if (o.isLOD && o.autoUpdate) { lods.push(o); o.autoUpdate = false; } // (all of its levels, not only the one for this distance)
    });
    try { r.render(scene, camera); } finally {
      for (const [o, was] of hidden) o.visible = was;
      for (const o of culled) o.frustumCulled = true;
      for (const o of lods) o.autoUpdate = true;
      if (this.shadows) this.shadows.wasLit = false; // (the shadow maps hold all of it: every one is drawn again next frame)
    }
  }

  /** Called once per frame, instead of renderer.render(). */
  render(dt) {
    const now = performance.now(), frame = now - this.last; this.last = now;
    if (this.g.dying || this.g.player?.inCar?.slid > 0) this.hush(); const hushed = now < (this.hushed || 0); this.skip = this.hitches.skip(frame) || hushed;   // (nor the seconds of a fall or a death: a change of level then would stop the game for as long as it takes to build every shader)
    // (one answer for all three below)
    if (!hushed) this.finish(); this.measure(frame);
    this.resolution(frame);
    this.pm.frame(frame); // the frame monitor, and the adaptive governor (perfmode.js)
    this.r.info.reset();
    this.weather?.update(dt); this.smog?.update(dt);
    this.shadows?.update(this.g.clock?.sunVec);
    if (this.warm && this.g.clock) { this.warm = false; this.warmShaders(); } // (once the scene has all its lights: they are part of every program)
    this.pm.gpuBegin(); flushMarks(this.r);   // (new bullet holes and dents on the cars)
    // indoors (room.js) the still meshes that no door or window shows are left out of the frame
    const room = view.room, restore = room ? room.hide(this.scene) : null;
    if (this.wasIndoors && !room && this.shadows) this.shadows.wasLit = false;   // (the maps drawn indoors lack them: all again)
    this.wasIndoors = !!room;
    if (this.usePost) { this.fx.setDof(store.get('dof') ? this.cinematic() : null); this.fx.render(dt); }
    else this.r.render(this.scene, this.camera);
    restore?.();
    this.pm.gpuEnd();
    this.hintEl.classList.toggle('hidden', !(this.g.state === 'play' && !document.pointerLockElement && store.get('lookHint') && !Input.padActive));
    if (this.perf !== 'off') {
      this.fps += (1000 / Math.max(1, frame) - this.fps) * 0.1; this.fpsT += frame;
      if (this.fpsT > 400) {
        this.fpsT = 0; const i = this.r.info.render, p = this.preset;
        this.fpsEl.textContent = this.perf === 'fps' ? `${Math.round(this.fps)} FPS`
          : `${Math.round(this.fps)} FPS · ${frame.toFixed(1)} ms · cpu ${this.pm.cpuMs.toFixed(1)} ms${this.pm.gpuMs === null ? '' : ` · gpu ${this.pm.gpuMs.toFixed(1)} ms`} · ${this.pm.info.gpu} · ${i.calls} draws · ${Math.round(i.triangles / 1000)}K tris · ${store.custom ? 'CUSTOM' : p.name}${this.auto ? ' (auto)' : ''}${this.pm.level ? ` · adaptive ${this.pm.level}/${LADDER_LEN}` : ''}`
          + ` · ${this.r.domElement.width}×${this.r.domElement.height}${store.get('dynRes') && this.res ? ` (dyn ${Math.round(this.resScale * 100)}%)` : ''}`
          + `${this.shadows?.on ? ` · shadows ${this.shadows.level.cascades}×${this.shadows.level.size}` : p.shadow ? ` · shadow ${p.shadow}` : ''}`
          + `${this.usePost ? ` + post${p.ao ? ' + AO' : ''}${p.ssr ? ' + SSR' : ''}${p.msaa ? ` + MSAA ${p.msaa}x` : ''}${p.smaa ? ' + SMAA' : ''}${store.get('motionBlur') ? ' + blur' : ''}` : ''}`
          + `${this.weather?.rain > 0.01 ? ` · rain ${this.weather.rain.toFixed(2)}` : ''}`;
      }
    }
  }

  /** Depth of field for the cinematic cameras: the slow fly-over behind the main menu is focused on the streets it circles. */
  cinematic() {
    const g = this.g;
    if (g.debugCam || !(g.state === 'title' || (g.state === 'settings' && g.settingsBack === 'title'))) return null;
    return this.camera.position.distanceTo(TITLE_TARGET);
  }

  /** Automatic quality: a slow stretch drops one level. It never goes back up on its own. */
  measure(frame) {
    if (this.hold > 0) { this.hold -= frame; return; }
    if (this.g.state !== 'play' || this.skip) { this.acc = 0; this.n = 0; return; } // paused, or the tab was hidden
    this.acc += frame; this.n++;
    if (this.acc < WINDOW_MS) return;
    const average = this.acc / this.n; this.acc = 0; this.n = 0;
    if (average > 1000 / UNPLAYABLE_FPS) { if (++this.crawl >= 2) { this.crawl = 0; if (this.rescue()) return; } } else this.crawl = 0;
    // (with dynamic resolution on, a level is dropped only once the resolution has gone as low as it goes, or when fewer pixels would not help; a frame-rate limit is not slowness)
    const cap = store.get('fpsLimit'), slowMs = cap ? Math.max(SLOW_MS, (1000 / cap) * 1.25) : SLOW_MS;
    const resLeft = store.get('dynRes') && this.res < RES_STEPS.length - 1; // fewer pixels still to be had
    this.slow = this.auto && average > slowMs && (!resLeft || limitedBy(this.pm.gpuMs, average) !== 'gpu') ? this.slow + 1 : 0;
    const i = LEVELS.indexOf(this.name);
    // (a change of level builds every shader again, a long stop: with the resolution not tried first, wait as long as it would have taken)
    if (this.slow >= (resLeft ? 3 : 1) && i > 0) {
      this.slow = 0; this.apply(LEVELS[i - 1]);
      this.g.hud.toast(`GRAPHICS · ${this.preset.name}`, 'lowered automatically to keep the game smooth');
    }
  }

  /** A message that stays until it is clicked away, or for a while. */
  note(title, text, ms = 25000) {
    this.noteEl?.remove();
    const d = this.noteEl = document.createElement('div'); d.id = 'gfxnote';
    d.append(Object.assign(document.createElement('b'), { textContent: title }), Object.assign(document.createElement('span'), { textContent: text }));
    d.onclick = () => d.remove(); setTimeout(() => d.remove(), ms); document.body.append(d);
  }

  /**
   * The game crawls (about five seconds under UNPLAYABLE_FPS): everything that costs is put down at once instead of one step every twenty seconds. Automatic
   * quality goes to LOW; a level the player chose stays chosen, and only what is in use is lowered (as adaptive quality does), until they pick a level again. Once a session.
   */
  rescue() {
    if (this.rescued || this.forced) return false;
    this.rescued = true;
    if (this.auto) this.name = 'low';
    this.pm.lowest(); // (applies the level too)
    this.setRes(RES_STEPS.length - 1);
    if (!this.pm.info.software) this.note('GRAPHICS LOWERED: THE GAME WAS TOO SLOW', `The game is drawn by: ${this.pm.info.gpu}. If this computer has a better graphics card, choose it for the browser in Windows: Settings → System → Display → Graphics. You can raise the quality again in the settings.`);
    return true;
  }

  // ---------------------------------------------------------------- pause card
  /** The controls listed on the pause card, with the player's own keys (made again when a binding changes). */
  buildHelp() {
    const box = document.querySelector('#pause .pz-side'); if (!box) return;
    const codes = (ids) => [...new Set(ids.map((id) => Input.binding(id)?.keys[0]).filter(Boolean))];
    const cap = (code) => { const m = mouseIcon(code); return m ? `<kbd class="mouse" title="${keyName(code)}">${m}<span>${MOUSE[code].toUpperCase()}MB</span></kbd>` : `<kbd${keyName(code).length > 1 ? ' class="wide"' : ''}>${keyName(code)}</kbd>`; };
    let i = 0;
    const row = ([ids, what, kind]) => {
      const c = codes(ids);
      // the four movement keys as the keyboard has them: one above, three below
      const caps = kind === 'wasd' && c.length === 4 ? `<span class="cluster">${c.map(cap).join('')}</span>` : c.map(cap).join('');
      return `<div class="pz-k" style="--i:${i++}"><span class="caps">${caps}</span><span class="what">${what}</span></div>`;
    };
    box.innerHTML = `<h4>CONTROLS</h4><div class="pz-help">${HELP.map(([group, rows]) => `<section class="pz-grp"><h5>${group}</h5>${rows.map(row).join('')}</section>`).join('')}</div>`;
  }
  /** Keys 1-5 pick a quality while the game is paused. */
  menuKeys(I) {
    ['auto', ...LEVELS].forEach((c, i) => {
      if (!I.pressed(`Digit${i + 1}`)) return;
      store.set('gfxPreset', c);
      this.g.hud.toast(`GRAPHICS · ${c.toUpperCase()}`, c === 'auto' ? `starting at ${this.preset.name}` : '');
    });
  }
}
