// Settings: hands every value prefs.js keeps to the system it belongs to, at start-up and whenever one changes. The settings screen
// (settingsmenu.js) and the in-game keys only ever change the store; this file is the one place that knows what each setting does.
//
//   read live      many settings are simply read where they are used, every frame (camera.js: field of view, distance, shake; hud.js:
//                  minimap, units; main.js: the frame-rate limit, gearbox, slow motion). Nothing to do here for those.
//   pushed         the rest are pushed into their system here: volumes into the audio buses, picture settings into the post chain,
//                  quality options into a graphics rebuild (batched: one rebuild for a preset that changes ten options), the bindings
//                  into the input, the interface options into CSS classes and variables on <html>.
//   display        fullscreen and the monitor go through the Fullscreen API (and the Window Management API for other screens). The
//                  browser only allows fullscreen from a click or a key press: a saved fullscreen is entered on the first one.
import { store, DEF } from './prefs.js';
import { Input } from './input.js';

const BUS = { volVehicles: 'vehicle', volWeapons: 'weapon', volAmbience: 'ambient', volUI: 'ui' };
const LOOK = new Set(['gamma', 'contrast', 'saturation', 'chromatic', 'grain', 'vignette', 'sharpen', 'grade', 'colorblind', 'cbStrength', 'bloomInt', 'motionBlur']);
const MOUSE = new Set(['mouseSens', 'mouseX', 'mouseY', 'invertX', 'invertY', 'mouseSmooth', 'padOn', 'padSens', 'padInvertY', 'padDead', 'rumble']);
const CLASSES = { // setting → [class on <html>, set when the value is...]
  hudShow: ['hud-off', false], hudSusp: ['no-susp', false], hudObj: ['no-obj', false], hudPrompts: ['no-prompts', false], hudSpeedo: ['no-speedo', false],
  miniShow: ['no-mini', false], gps: ['no-gps', false], hitmarker: ['no-hitmark', false], highContrast: ['hc', true], reduceFlash: ['calm', true], subNames: ['no-speaker', false],
};
const XHAIR = { cream: '#efe3c6', white: '#ffffff', green: '#5dff7a', yellow: '#ffe14d', cyan: '#4de8ff', magenta: '#ff5ce1' };

export class Settings {
  constructor(G) {
    this.g = G;
    this.root = document.documentElement;
    this.pendingGfx = false;
    store.on('*', (id, v) => this.apply(id, v));
    store.on('binds', (id, b) => { Input.setBindings(b); G.gfx?.buildHelp(); G.menu?.titleControls?.(); });
    // the browser's own fullscreen exit (Esc held, F11) is reflected in the setting
    document.addEventListener('fullscreenchange', () => {
      const on = !!document.fullscreenElement;
      if (!on && store.get('displayMode') === 'fullscreen' && !this.switching) store.set('displayMode', 'windowed');
      if (on) try { navigator.keyboard?.lock?.(['Escape'])?.catch?.(() => {}); } catch { /* Esc then leaves fullscreen as well as pausing */ }
      G.menu?.refresh();
    });
    // a saved fullscreen: on the first click or key (browsers refuse it without one)
    if (store.get('displayMode') === 'fullscreen') {
      const go = () => { removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); this.applyDisplay(); };
      addEventListener('pointerdown', go, true); addEventListener('keydown', go, true);
    }
    // the background mute
    const away = () => G.sound.setAway?.(document.visibilityState === 'hidden' || !document.hasFocus());
    document.addEventListener('visibilitychange', away); addEventListener('blur', away); addEventListener('focus', away);
    this.applyAll();
    if (store.problems.length) setTimeout(() => G.hud?.toast('SETTINGS REPAIRED', store.problems[0], true), 1500);
  }

  /** Everything at once (start-up). */
  applyAll() {
    Input.setBindings(store.binds);
    for (const id of Object.keys(store.v)) if (id !== 'displayMode' && id !== 'monitor') this.apply(id, store.v[id], true);
  }

  apply(id, v, init = false) {
    const G = this.g, S = G.sound;
    if (BUS[id]) { S.setBus(BUS[id], v / 100); return; }
    if (LOOK.has(id)) { G.gfx?.look(); return; }
    if (MOUSE.has(id)) { this.inputOptions(); return; }
    if (CLASSES[id]) { const [c, when] = CLASSES[id]; this.root.classList.toggle(c, v === when); return; }
    if (DEF[id]?.gfx || id === 'gfxPreset') { if (!init) this.gfxSoon(); return; }
    switch (id) {
      case 'volMaster': S.setVolume(v / 100); break;
      case 'volDialogue': G.comms?.voice.setLevel(v / 100); break;
      case 'dynRange': S.setRange(v); break;
      case 'audioOut': S.setMono(v === 'mono'); break;
      case 'audioDevice': S.setSink(v); break;
      case 'bgMute': S.bgMute = v; if (S.ctx) S.applyGain(); break;
      case 'subtitles': G.comms?.setSubs(v); break;
      case 'subSize': this.root.style.setProperty('--sub-k', String(v / 100)); break;
      case 'subBg': this.root.style.setProperty('--sub-bg', String(v / 100)); this.root.classList.toggle('sub-clear', v < 25); break;
      case 'brightness': if (G.clock) G.clock.setExposure(G.clock.cur.exp); break;
      case 'renderScale': case 'dynRes': if (!init) G.gfx?.setResolution(); break;
      case 'displayMode': case 'monitor': this.applyDisplay(); break;
      case 'perf': G.gfx?.setPerf(v); break;
      case 'adaptive': G.gfx?.pm.setAdaptive(v); break; // the governor of perfmode.js (background saving is read where the frame loop uses it)
      case 'sprintMode': case 'aimMode': Input.setModes({ sprintMode: store.get('sprintMode'), aimMode: store.get('aimMode') }); break;
      case 'hudScale': G.gfx?.resize(); break;
      case 'hudOpacity': this.root.style.setProperty('--hud-a', String(v / 100)); this.root.classList.toggle('hud-dim', v < 100); break;
      case 'uiScale': this.root.style.setProperty('--menu-k', String(v / 100)); break;
      case 'xhair': for (const s of ['circle', 'dot', 'cross', 'off']) this.root.classList.toggle(`xh-${s}`, v === s); break;
      case 'xhairSize': this.root.style.setProperty('--xh-k', String(v / 100)); break;
      case 'xhairColor': this.root.style.setProperty('--xh', XHAIR[v] || XHAIR.cream); break;
      case 'camFar': break;   // (the camera reads it itself: camera.js far / first)
      case 'soundCues': G.cues?.enable(v); break;
      default: break; // read where it is used
    }
  }

  /** The quality options changed: one rebuild for however many changed at once. */
  gfxSoon() {
    if (this.pendingGfx) return;
    this.pendingGfx = true;
    queueMicrotask(() => {
      this.pendingGfx = false;
      const gfx = this.g.gfx, p = store.get('gfxPreset');
      if (p !== gfx.choice) gfx.choose(p); else gfx.apply(gfx.name);
    });
  }

  inputOptions() {
    const v = store.v;
    Input.setOptions({
      sens: v.mouseSens, sensX: v.mouseX / 100, sensY: v.mouseY / 100, invertX: v.invertX, invertY: v.invertY, smooth: (v.mouseSmooth / 100) * 0.85,
      pad: v.padOn, padSens: v.padSens, padInvertY: v.padInvertY, dead: v.padDead / 100, rumble: v.rumble / 100,
    });
  }

  // ---------------------------------------------------------------- display
  /** Fullscreen on the chosen monitor, or a window. */
  async applyDisplay() {
    const want = store.get('displayMode') === 'fullscreen';
    this.switching = true;
    try {
      if (want) {
        const screen = this.screens?.find((s) => s.id === store.get('monitor'))?.screen;
        if (!document.fullscreenElement || screen) await document.documentElement.requestFullscreen?.(screen ? { screen, navigationUI: 'hide' } : { navigationUI: 'hide' });
      } else if (document.fullscreenElement) await document.exitFullscreen?.();
    } catch (e) {
      console.warn('fullscreen', e);
      if (want && !document.fullscreenElement) {
        this.switching = false; store.set('displayMode', 'windowed');
        this.g.hud?.toast('FULLSCREEN REFUSED', 'the browser only allows it after a click or a key', true);
      }
    } finally { setTimeout(() => { this.switching = false; }, 300); }
  }
  /** The other monitors (Window Management API): asks the browser's permission. Returns [{ id, label, screen }]. */
  async detectScreens() {
    if (!('getScreenDetails' in window)) return [];
    try {
      const d = await window.getScreenDetails();
      this.screens = d.screens.map((s, i) => ({ id: `${s.label || 'screen'}#${i}`, label: `${(s.label || `MONITOR ${i + 1}`).toUpperCase()} · ${s.width}×${s.height}${s.isPrimary ? ' · PRIMARY' : ''}`, screen: s }));
    } catch { this.screens = []; }
    return this.screens;
  }
  /** The audio outputs the browser names (it names them only once the page may see them). */
  async detectDevices() {
    try {
      const list = (await navigator.mediaDevices?.enumerateDevices?.()) || [];
      return list.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default' && d.label).map((d) => ({ id: d.deviceId, label: d.label.toUpperCase() }));
    } catch { return []; }
  }

  // ---------------------------------------------------------------- in-game keys that change a setting
  toggleCamera() {
    const o = [false, true, 'first'], v = o[(o.indexOf(store.get('camFar')) + 1) % o.length];
    store.set('camFar', v);
    this.g.hud?.toast('CAMERA', v === 'first' ? 'FIRST PERSON' : v ? 'FAR' : 'CLOSE', false, true);
  }
  cyclePerf() { const o = ['off', 'fps', 'detailed']; store.set('perf', o[(o.indexOf(store.get('perf')) + 1) % o.length]); }

  // ---------------------------------------------------------------- what the rest of the game asks
  /** How much damage Calvin takes, and how fast suspicion grows. */
  get damageK() { return { easy: 0.6, normal: 1, hard: 1.4 }[store.get('difficulty')] ?? 1; }
  get suspicionK() { return { easy: 0.75, normal: 1, hard: 1.25 }[store.get('difficulty')] ?? 1; }
  /** Mouse and stick look while aiming (the aiming sensitivity). */
  get aimK() { return store.get('aimSens') / 100; }
  /** How big the HUD is, on top of the screen's own size. */
  get hudK() { return store.get('hudScale') / 100; }
  /** Pointer-lock options: raw mouse input where the browser has it (Chromium). */
  lockOptions() { return store.get('rawInput') && RAW ? { unadjustedMovement: true } : undefined; }

  /** Show what is set now (kept for older callers). */
  refresh() { this.g.menu?.refresh(); }
}
/** Chromium-based browsers can turn the operating system's mouse acceleration off for the pointer lock. */
export const RAW = typeof navigator !== 'undefined' && /Chrome\//.test(navigator.userAgent);
