// Graphics: quality presets (with an automatic mode), post-processing, sun shadow framing, an FPS overlay,
// UI scaling and the pause-screen menu. Everything that decides how the game looks lives here, so new looks are one-file changes.
import * as THREE from 'three';
import { PostFX } from './postfx.js';
import { Shadows } from './shadows.js';
import { installHaze, Weather } from './atmosphere.js';
import { setStoneQuality } from './stone.js';

// the height and salt haze goes into three.js's fog chunks here, at load, before any shader is compiled (?nohaze: without, for testing)
if (!new URLSearchParams(location.search).has('nohaze')) attempt(() => installHaze());

// The post chain (postfx.js) runs at every level the graphics card allows; the levels choose which passes and how sharp they are.
// bloom: strength (0 = off), bloomScale: its resolution, ao: ambient occlusion and aoScale its resolution, msaa: samples on the scene.
// shadow: sun shadows (shadows.js picks the cascades for the level; `shadow` and `range` size the single map used when cascades are unavailable).
export const PRESETS = {
  low: { name: 'LOW', pixel: 1, shadow: 0, range: 45, far: 300, traffic: 14, bloom: 0, ao: false, msaa: 0, grain: 0.018 },
  medium: { name: 'MEDIUM', pixel: 1.25, shadow: 1024, range: 55, far: 380, traffic: 24, bloom: 0.35, bloomScale: 0.5, ao: true, aoScale: 0.5, msaa: 0 },
  high: { name: 'HIGH', pixel: 1.75, shadow: 2048, range: 70, far: 430, traffic: 32, bloom: 0.4, bloomScale: 1, ao: true, aoScale: 0.5, msaa: 0 },
  ultra: { name: 'ULTRA', pixel: 2, shadow: 4096, range: 85, far: 520, traffic: 40, bloom: 0.45, bloomScale: 1, ao: true, aoScale: 1, msaa: 4 },
};
const CHOICES = ['auto', 'low', 'medium', 'high', 'ultra'];
const EV_STEPS = [-1, -0.5, 0, 0.5, 1]; // the brightness setting: exposure in stops on top of the clock's own
const SLOW_MS = 27;        // average frame time that counts as too slow (about 37 fps)
const WINDOW_MS = 2500;    // how long each measurement lasts
// Dynamic resolution: the level's effects, textures and distances stay as they are; when frames take longer than 60 fps allows, the
// picture is drawn with fewer pixels (scaled up to the screen), and they are given back when there is time to spare.
const RES_STEPS = [1, 0.9, 0.8, 0.7, 0.6, 0.5]; // share of the level's pixel density (0.5: half as many pixels across and down)
const RES_WINDOW = 700;    // ms of frames per verdict
const RES_SLOW = 19;       // average frame ms that is too slow (under ~53 fps): a step down (two when far too slow)
const RES_FAST = 17.6;     // average frame ms that counts as holding 60 fps
const RES_UP_WAIT = 3000;  // ms of holding 60 before trying a step up; doubled each time a try fails (up to a minute)

const CSS = `
#topright, #minimap-wrap, #route-info, #gauge, #prompt, #toasts { zoom: var(--ui, 1); } /* the mission card and weapon panel sit inside #topright, which scales them */
#pause .result-card { max-width: min(660px, 94vw); }
#fps { position: fixed; left: 50%; bottom: 8px; transform: translateX(-50%); z-index: 5; white-space: nowrap; font: 12px monospace; color: #9f9; background: rgba(0,0,0,.65); padding: 3px 7px; pointer-events: none; }
#lookhint { position: fixed; left: 50%; top: 10px; transform: translateX(-50%); z-index: 3; font: 600 13px var(--display); letter-spacing: 2px; white-space: nowrap;
  color: var(--parch); background: linear-gradient(90deg, rgba(10,7,4,0), rgba(10,7,4,.55) 20%, rgba(10,7,4,.55) 80%, rgba(10,7,4,0)); padding: 4px 36px; text-shadow: 0 1px 2px #000; pointer-events: none; }
`;

const HELP = [
  ['W A S D', 'move / drive'], ['SHIFT', 'run'], ['SPACE', 'jump · handbrake'], ['CTRL', 'crouch'],
  ['F', 'get in / out of a car'], ['E / Q', 'gears · shops'], ['MOUSE', 'look · aim (right) · shoot (left)'], ['TAB / 1-7', 'weapons'],
  ['R', 'reload · reset car'], ['C', 'camera distance'], ['M', 'city map'], ['K', 'mute'], ['J', 'subtitles on / off'], ['V', 'voice volume'], ['F3', 'show FPS'],
];

function attempt(fn, fallback = null) { try { return fn(); } catch (e) { console.warn(e); return fallback; } }
const TITLE_TARGET = new THREE.Vector3(150, 0, -80); // where the main menu's camera looks (main.js titleCam)

export class Graphics {
  constructor(G, renderer, camera, sun, scene) {
    Object.assign(this, { g: G, r: renderer, camera, sun, scene });
    this.fx = attempt(() => PostFX.create(renderer, scene, camera));
    this.ev = Number(attempt(() => localStorage.getItem('islaRoja.ev'))) || 0; if (!EV_STEPS.includes(this.ev)) this.ev = 0;
    if (new URLSearchParams(location.search).has('nopost')) this.fx = null; // testing: straight to the screen
    this.shadows = new URLSearchParams(location.search).has('nocsm') ? null : attempt(() => new Shadows(renderer, scene, camera, sun)); // ?nocsm: the old single map
    this.weather = attempt(() => new Weather(G, scene, camera, sun)); // showers, wet streets, the wind in the trees (atmosphere.js)
    const forced = new URLSearchParams(location.search).get('gfx');
    const saved = forced || attempt(() => localStorage.getItem('islaRoja.gfx'));
    this.choice = CHOICES.includes(saved) ? saved : 'auto';
    this.auto = this.choice === 'auto' && !forced; // a ?gfx=... link pins the quality (used for testing)
    this.name = this.choice === 'auto' ? 'medium' : this.choice; // auto starts in the middle and only ever steps down when the game is slow
    this.last = performance.now(); this.acc = 0; this.n = 0; this.slow = 0; this.hold = 0;
    this.fps = 60; this.fpsT = 0; this.showFps = false;
    this.dyn = attempt(() => localStorage.getItem('islaRoja.dynres')) !== '0'; // on unless turned off in the settings
    this.res = 0; this.resAcc = 0; this.resN = 0; this.resHold = 0; this.resGood = 0; this.resWait = RES_UP_WAIT; this.resTry = false;
    renderer.info.autoReset = false; // the post-processing passes would otherwise hide most of the draw calls

    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    this.fpsEl = Object.assign(document.createElement('div'), { id: 'fps' }); this.fpsEl.classList.add('hidden');
    this.hintEl = Object.assign(document.createElement('div'), { id: 'lookhint', textContent: 'CLICK TO LOOK AROUND' }); this.hintEl.classList.add('hidden');
    document.body.append(this.fpsEl, this.hintEl);
    this.buildMenu();

    addEventListener('keydown', (e) => { if (e.code === 'F3') { e.preventDefault(); this.setFps(!this.showFps); } });
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.fpsEl.textContent = 'The graphics card reset. Reload the page to carry on.'; this.fpsEl.classList.remove('hidden');
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());
    this.apply(this.name);
    this.resize();
  }

  /** The frame-rate counter (F3, or the settings screen). */
  setFps(on) { this.showFps = !!on; this.fpsEl.classList.toggle('hidden', !this.showFps); this.g.settings?.refresh(); }

  get preset() { return PRESETS[this.name]; }
  /** How many cars of traffic to keep around the player. */
  get traffic() { return this.preset.traffic; }

  apply(name) {
    const p = PRESETS[name], { r, sun, scene } = this;
    this.name = name;
    this.g?.city?.grass?.setRange({ low: 12, medium: 20, high: 26, ultra: 32 }[name] ?? 26); // how far the grass blades reach (grass.js)
    this.res = 0; this.resWait = RES_UP_WAIT; this.resTry = false; this.resGood = 0; // a new level starts at its full resolution
    r.setPixelRatio(this.pixelRatio(p));
    r.setSize(innerWidth, innerHeight);
    this.shadows?.apply(p.shadow ? name : null); // cascades from Medium up (they hide the sun light and stand in for it)
    setStoneQuality(name); // the stone's relief from Medium up, and how far its carved stonework is drawn (stone.js)
    sun.castShadow = p.shadow > 0 && !this.shadows?.on;
    if (sun.castShadow) {
      sun.shadow.map?.dispose(); sun.shadow.map = null;
      sun.shadow.mapSize.set(p.shadow, p.shadow);
      Object.assign(sun.shadow.camera, { left: -p.range, right: p.range, top: p.range, bottom: -p.range });
      sun.shadow.camera.updateProjectionMatrix();
    }
    scene.fog.far = p.far * 3.2; scene.fog.near = Math.max(90, p.far * 0.5); // the island has real distances
    this.usePost = !!this.fx;
    r.domElement.style.filter = this.usePost ? 'none' : ''; // the post chain does the colour grade itself
    const grade = document.getElementById('grade'); if (grade) grade.style.display = this.usePost ? 'none' : '';
    this.fx?.apply(p);
    this.hold = 2500; this.acc = 0; this.n = 0; this.slow = 0; // ignore the hitch of switching
    this.drawMenu();
  }

  choose(choice) {
    this.choice = choice; this.auto = choice === 'auto';
    attempt(() => localStorage.setItem('islaRoja.gfx', choice));
    this.apply(choice === 'auto' ? this.name : choice);
    this.g.hud.toast(`GRAPHICS · ${choice === 'auto' ? 'AUTO' : PRESETS[choice].name}`, choice === 'auto' ? `starting at ${this.preset.name}` : '');
  }

  resize() {
    this.fx?.resize();
    const k = Math.min(1.1, Math.max(0.6, innerHeight / 1000)) * (this.g.settings?.hudK ?? 1);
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
    const a = Math.round((right.x * P.x + right.z * P.z) / texel) * texel, b = Math.round((up.x * P.x + up.z * P.z) / texel) * texel, c = dir.x * P.x + dir.z * P.z;
    const x = right.x * a + up.x * b + dir.x * c, y = right.y * a + up.y * b + dir.y * c, z = right.z * a + up.z * b + dir.z * c;
    sun.position.set(x + dir.x * 181, y + dir.y * 181, z + dir.z * 181); sun.target.position.set(x, y, z);
  }

  /** The level's pixel density times the dynamic resolution's share. */
  pixelRatio(p = this.preset) { return Math.min(devicePixelRatio, p.pixel) * this.resScale; }
  get resScale() { return this.dyn ? RES_STEPS[this.res] : 1; }

  /** Turns dynamic resolution on or off (the settings screen). */
  setDyn(on) {
    this.dyn = !!on; attempt(() => localStorage.setItem('islaRoja.dynres', on ? '1' : '0'));
    this.resWait = RES_UP_WAIT; this.resTry = false; this.resGood = 0; this.setRes(0);
    this.drawMenu();
  }

  setRes(i) {
    this.res = Math.max(0, Math.min(RES_STEPS.length - 1, i));
    this.r.setPixelRatio(this.pixelRatio()); this.fx?.resize();
    this.resHold = 500; this.resAcc = 0; this.resN = 0; // the targets are remade: let that hitch pass before judging again
  }

  /** Dynamic resolution: a verdict on every RES_WINDOW ms of frames. Too slow: fewer pixels at once. Holding 60 for a while: one
   *  step back up, kept if it still holds 60, undone (and tried again only after twice as long) if not. */
  resolution(frame) {
    if (!this.dyn) return;
    if (this.resHold > 0) { this.resHold -= frame; return; }
    if (frame > 250) { this.resAcc = 0; this.resN = 0; return; } // a hitch or the tab hidden: no verdict on the graphics
    this.resAcc += frame; this.resN++;
    if (this.resAcc < RES_WINDOW) return;
    const avg = this.resAcc / this.resN; this.resAcc = 0; this.resN = 0;
    const last = RES_STEPS.length - 1;
    if (avg > RES_SLOW) {
      this.resGood = 0;
      if (this.resTry) { this.resTry = false; this.resWait = Math.min(60000, this.resWait * 2); this.setRes(this.res + 1); return; } // the step up did not hold
      if (this.res < last) this.setRes(this.res + (avg > 28 ? 2 : 1));
      return;
    }
    if (this.resTry) { this.resTry = false; this.resWait = RES_UP_WAIT; } // the step up held
    if (avg > RES_FAST || this.res === 0) { this.resGood = 0; return; }
    if ((this.resGood += RES_WINDOW) >= this.resWait) { this.resGood = 0; this.resTry = true; this.setRes(this.res - 1); }
  }

  /** Called once per frame, instead of renderer.render(). */
  render(dt) {
    const now = performance.now(), frame = now - this.last; this.last = now;
    this.measure(frame);
    this.resolution(frame);
    this.r.info.reset();
    this.weather?.update(dt);
    this.shadows?.update(this.g.clock?.sunVec);
    if (this.usePost) { this.fx.setDof(this.cinematic()); this.fx.render(dt); }
    else this.r.render(this.scene, this.camera);
    this.hintEl.classList.toggle('hidden', !(this.g.state === 'play' && !document.pointerLockElement));
    if (this.showFps) {
      this.fps += (1000 / Math.max(1, frame) - this.fps) * 0.1; this.fpsT += frame;
      if (this.fpsT > 400) {
        this.fpsT = 0; const i = this.r.info.render;
        this.fpsEl.textContent = `${Math.round(this.fps)} FPS · ${frame.toFixed(1)} ms · ${i.calls} draws · ${Math.round(i.triangles / 1000)}K tris · ${this.preset.name}${this.auto ? ' (auto)' : ''}${this.dyn ? ` · res ${Math.round(this.resScale * 100)}%` : ''}${this.shadows?.on ? ` · shadows ${this.shadows.level.cascades}×${this.shadows.level.size}` : ''}${this.usePost ? ` + post${this.preset.ao ? ' + AO' : ''}${this.preset.msaa ? ` + MSAA ${this.preset.msaa}x` : ' + SMAA'}` : ''}${this.weather?.rain > 0.01 ? ` · rain ${this.weather.rain.toFixed(2)}` : ''}`;
      }
    }
  }

  /** Depth of field for the cinematic cameras: the slow fly-over behind the main menu is focused on the streets it circles. */
  cinematic() {
    const g = this.g;
    if (g.debugCam || !(g.state === 'title' || (g.state === 'settings' && g.settingsBack === 'title'))) return null;
    return this.camera.position.distanceTo(TITLE_TARGET);
  }

  /** Automatic quality: two slow stretches in a row drop one level. It never goes back up on its own. */
  measure(frame) {
    if (this.hold > 0) { this.hold -= frame; return; }
    if (this.g.state !== 'play' || frame > 250) { this.acc = 0; this.n = 0; return; } // paused, or the tab was hidden
    this.acc += frame; this.n++;
    if (this.acc < WINDOW_MS) return;
    const average = this.acc / this.n; this.acc = 0; this.n = 0;
    // (with dynamic resolution on, a level is dropped only once the resolution has gone as low as it goes)
    this.slow = this.auto && average > SLOW_MS && (!this.dyn || this.res === RES_STEPS.length - 1) ? this.slow + 1 : 0;
    const order = Object.keys(PRESETS), i = order.indexOf(this.name);
    if (this.slow >= 1 && i > 0) {
      this.slow = 0; this.apply(order[i - 1]);
      this.g.hud.toast(`GRAPHICS · ${this.preset.name}`, 'lowered automatically to keep the game smooth');
    }
  }

  // ---------------------------------------------------------------- pause menu
  buildMenu() {
    // the graphics level lives on the settings screen; the pause card lists the controls
    const slot = document.getElementById('gfx-slot'), card = document.querySelector('#pause .result-card');
    if (card) {
      const box = Object.assign(document.createElement('div'), { id: 'pause-extra' });
      box.innerHTML = `<h4>CONTROLS</h4><div class="help">${HELP.map(([k, v]) => `<div><b>${k}</b>${v}</div>`).join('')}</div>`;
      card.append(box);
    }
    if (!slot) return;
    slot.innerHTML = `<div class="pills" id="gfx-buttons" style="justify-content:flex-start">${CHOICES.map((c, i) => `<button class="pill" data-q="${c}">${i + 1} ${c.toUpperCase()}</button>`).join('')}</div><div id="gfx-note"></div>
      <div class="set-row"><span>DYNAMIC RESOLUTION<small>fewer pixels whenever the game runs under 60 fps</small></span><div class="pills" id="gfx-dyn"><button class="pill" data-dyn="1">ON</button><button class="pill" data-dyn="0">OFF</button></div></div>
      <div class="set-row"><span>BRIGHTNESS<small>exposure, on top of the time of day</small></span><div class="pills" id="gfx-ev">${EV_STEPS.map((v) => `<button class="pill" data-ev="${v}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v) === 0.5 ? '½' : Math.abs(v)}</button>`).join('')}</div></div>`;
    slot.querySelectorAll('button[data-q]').forEach((b) => b.addEventListener('click', () => this.choose(b.dataset.q)));
    slot.querySelectorAll('button[data-ev]').forEach((b) => b.addEventListener('click', () => this.setEv(Number(b.dataset.ev))));
    slot.querySelectorAll('button[data-dyn]').forEach((b) => b.addEventListener('click', () => this.setDyn(b.dataset.dyn === '1')));
    this.buttons = [...slot.querySelectorAll('button[data-q]')]; this.evButtons = [...slot.querySelectorAll('button[data-ev]')]; this.dynButtons = [...slot.querySelectorAll('button[data-dyn]')]; this.note = slot.querySelector('#gfx-note');
  }
  /** The brightness setting, in stops (-1 to +1); the clock applies it with its own exposure. */
  setEv(v) {
    this.ev = v; attempt(() => localStorage.setItem('islaRoja.ev', String(v)));
    this.g.clock?.setExposure(this.g.clock.cur.exp);
    this.drawMenu();
  }
  drawMenu() {
    if (!this.buttons) return;
    this.buttons.forEach((b) => b.classList.toggle('on', b.dataset.q === this.choice));
    this.evButtons.forEach((b) => b.classList.toggle('on', Number(b.dataset.ev) === this.ev));
    this.dynButtons.forEach((b) => b.classList.toggle('on', (b.dataset.dyn === '1') === this.dyn));
    this.note.textContent = this.choice === 'auto'
      ? `Auto picks the best level your computer keeps smooth. Now: ${this.preset.name}.`
      : `${this.preset.name}: ${this.preset.shadow ? 'shadows, ' : 'no shadows, '}${this.usePost ? `${this.preset.ao ? 'ambient occlusion, ' : ''}${this.preset.bloom ? 'bloom, ' : ''}colour grading, ` : ''}${this.preset.traffic} cars of traffic.`;
  }
  /** Keys 1-5 pick a quality while the game is paused. */
  menuKeys(I) { CHOICES.forEach((c, i) => { if (I.pressed(`Digit${i + 1}`)) this.choose(c); }); }
}
