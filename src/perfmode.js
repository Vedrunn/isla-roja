// Performance mode: the presets of the PERFORMANCE settings tab, the hardware check behind "analyse this PC", the adaptive-quality governor and the
// lightweight frame monitor. Nothing here draws anything: it reads and sets the settings of prefs.js, which graphics.js, shadows.js, fx.js and
// foliage.js turn into the picture.
//
//   presets     ULTRA PERFORMANCE / BALANCED PERFORMANCE / QUALITY PERFORMANCE set a graphics level plus the options each one differs on. The mode
//               shown is worked out from the settings (the first preset that all of them match), so it can never disagree with them: change any
//               option by hand and it reads CUSTOM, with every manual choice kept. Options a preset has no opinion on are left alone.
//   adaptive    an optional governor, on top of dynamic resolution (which reacts first). When the picture is still too slow with the resolution
//               down, it lowers the options that cost the most for the least visible difference, one rung of LADDER at a time, never below what the
//               player chose and never written to the settings: switching it off puts the player's own settings straight back. It waits between
//               changes and, after a rung that did not hold, waits longer before trying to climb again, so quality does not flicker.
//   monitor     a ring of the last frame times (one number written per frame); the figures are worked out only when something shows them.
import { store, DEF } from './prefs.js';
import { limitedBy } from './framelimit.js';

const RING = 300;                                   // frames kept (five seconds at 60 fps)
export const BG_FPS = 20;                           // the frame rate of a window that is open but not in front, with "save power in the background" on

// ---------------------------------------------------------------- presets
// `base` is the graphics level; `set` is every option the preset has a value for (a graphics option equal to the level's own simply follows it).
// The grade, grain, vignette, the lamps' glow and the lit streets stay in all three; Ultra Performance, like the game's own Low, draws no sun shadows
// and no bloom (measured on an integrated GPU, one shadow map and the bloom pass were the two most expensive options left once the geometry was cut).
export const PRESETS = {
  ultra: {
    name: 'ULTRA PERFORMANCE', tag: 'Very low-end PCs and integrated graphics', base: 'low',
    set: { shadowQ: 'off', shadowDist: 'near', shadowRate: 'minimal', aoQ: 'off', ssrQ: 'off', airQ: 'off', aaQ: 'smaa', anisoQ: '2', viewDist: 'near', grassQ: 'low', surfaceQ: 'low',
      bloomQ: 'off', particleQ: 'low', treeLodQ: 'close', renderScale: 67, dynRes: true, dynTarget: 45, sharpen: 40, motionBlur: 0, dof: false, bgThrottle: true, adaptive: true },
  },
  balanced: {
    name: 'BALANCED PERFORMANCE', tag: 'Recommended: most PCs', base: 'medium',
    set: { shadowQ: 'medium', shadowDist: 'mid', shadowRate: 'reduced', aoQ: 'half', ssrQ: 'on', airQ: 'on', aaQ: 'smaa', anisoQ: '4', viewDist: 'medium', grassQ: 'medium', surfaceQ: 'medium',
      bloomQ: 'low', particleQ: 'medium', treeLodQ: 'normal', renderScale: 83, dynRes: true, dynTarget: 60, sharpen: 20, motionBlur: 0, dof: true, bgThrottle: true, adaptive: true },
  },
  quality: {
    name: 'QUALITY PERFORMANCE', tag: 'Looks as designed, with the waste removed', base: 'high',
    set: { shadowQ: 'high', shadowDist: 'full', shadowRate: 'normal', aoQ: 'half', ssrQ: 'on', airQ: 'on', aaQ: 'smaa', anisoQ: '8', viewDist: 'far', grassQ: 'high', surfaceQ: 'high',
      bloomQ: 'low', particleQ: 'full', treeLodQ: 'normal', renderScale: 100, dynRes: true, dynTarget: 60, sharpen: 0, motionBlur: 0, dof: true, bgThrottle: true, adaptive: false },
  },
};
export const PRESET_IDS = Object.keys(PRESETS);
/** Every setting a preset sets (and so every one RESTORE DEFAULTS of the tab covers, with the graphics level). */
export const MANAGED = [...new Set(PRESET_IDS.flatMap((k) => Object.keys(PRESETS[k].set)))];

// ---------------------------------------------------------------- the ladder of the adaptive governor
// Each option's values from the most to the least demanding, and the order the governor gives them up in: what costs a lot and shows little first.
const ORDER = {
  aoQ: ['full', 'half', 'off'], bloomQ: ['high', 'low', 'off'], particleQ: ['full', 'medium', 'low'], ssrQ: ['on', 'off'], airQ: ['on', 'off'], shadowDist: ['full', 'mid', 'near'],
  aaQ: ['msaa8', 'msaa4', 'msaa2', 'smaa'], shadowRate: ['normal', 'reduced', 'minimal'], grassQ: ['max', 'ultra', 'high', 'medium', 'low'],
  shadowQ: ['ultra', 'high', 'medium', 'low'], surfaceQ: ['ultra', 'high', 'medium', 'low'], viewDist: ['island', 'extreme', 'vfar', 'far', 'medium', 'near'],
};
export const LADDER = [
  ['aoQ', 'half'], ['bloomQ', 'low'], ['particleQ', 'medium'], ['aaQ', 'smaa'], ['shadowRate', 'reduced'], ['ssrQ', 'off'], ['airQ', 'off'], ['shadowDist', 'mid'], ['aoQ', 'off'],
  ['grassQ', 'medium'], ['shadowQ', 'medium'], ['surfaceQ', 'medium'], ['viewDist', 'medium'], ['particleQ', 'low'],
  ['shadowDist', 'near'], ['grassQ', 'low'], ['shadowQ', 'low'], ['viewDist', 'near'],
];
/** `value` or, if that is lower on the option's list, `to`. */
const lower = (id, value, to) => { const o = ORDER[id], at = o.indexOf(value); return at >= 0 && o.indexOf(to) > at ? to : value; }; // (a value not on the list, such as anti-aliasing OFF, is already below every rung)

const GAP = 20000;          // ms between two changes of the governor
const UP_FIRST = 30000;     // ms of good frames before the first climb back; doubled each time a climb is undone (up to five minutes)
const WINDOW = 3000;        // ms of frames per verdict

// ---------------------------------------------------------------- the hardware
const TIERS = ['VERY LOW', 'LOW', 'MID', 'HIGH'];
// A rough guide from the card's name, in the order tested (software, high, mid, old, low); a card that matches none is taken for mid-range.
const GPU_TIER = [
  [/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i, 0],
  [/virgl|svga|parallels/i, 0],
  [/\brtx\b|gtx\s*(1070|1080|1660\s*(ti|super))|radeon\s*(rx\s*(5[7-9]\d\d|6\d\d\d|7\d\d\d)|pro w[5-7])|apple\s*m\d|arc\s*a7/i, 3],
  [/gtx\s*(10[3-6]\d|16\d\d|9[6-9]\d)|rx\s*[45]\d\d\b|rx\s*5[5-6]\d\d|vega\s*(56|64)|iris\s*xe|arc\s*a[35]/i, 2],
  [/mali-[34]|mali-t|adreno.*\b[1-5]\d\d\b|powervr|\bgma\b|hd graphics\s*[2-5]\d{2,3}\b|radeon\s*(r[2-5]|hd\s*[2-6])\b|geforce\s*(gt\s*[1-7]\d\d|gtx\s*[4-7]\d\d|[1-7]\d\d\b)/i, 0],
  [/intel|uhd|hd graphics|iris|radeon\s*(graphics|vega\s*\d+\b)|geforce\s*(mx|gt\b|gtx\s*9[0-5]\d)|adreno|mali|apple\s*gpu/i, 1],
];

export class PerfMode {
  constructor(gfx) {
    this.gfx = gfx; this.r = gfx.r;
    // monitor
    this.ring = new Float32Array(RING); this.at = 0; this.filled = 0;
    this.cpuMs = 0; this.gpuMs = null; this.sessionMs = 0; this.sessionN = 0; this.wants = new Set();
    // governor
    this.level = 0; this.caps = new Map(); this.adaptive = false;
    this.win = 0; this.winN = 0; this.slowRuns = 0; this.fastRuns = 0; this.lastChange = -1e9; this.upHold = UP_FIRST; this.lastUp = -1e9; this.goodSince = 0; this.history = [];
    this.hinted = false;
    this.initGpuTimer();
    this.info = this.detect();
  }

  // ---------------------------------------------------------------- the settings as the preset sees them
  /** A graphics option's value in use, with the governor's caps on top of the player's own choice (graphics.js asks this for every option). */
  eff(id, level) {
    const v = store.eff(id, level), to = this.caps.get(id);
    return to !== undefined && ORDER[id] ? lower(id, v, to) : v;
  }
  /** 'ultra' | 'balanced' | 'quality' when every setting matches a preset, 'default' when nothing has been touched, otherwise 'custom'. */
  current() {
    const g = store.get('gfxPreset');
    for (const k of PRESET_IDS) {
      const P = PRESETS[k];
      if (g === P.base && Object.entries(P.set).every(([id, v]) => (DEF[id]?.gfx ? store.eff(id, P.base) : store.get(id)) === v)) return k;
    }
    return MANAGED.every((id) => (DEF[id].gfx ? store.get(id) === null : store.get(id) === DEF[id].def)) && g === DEF.gfxPreset.def ? 'default' : 'custom';
  }

  /** Make the settings a preset's. Returns the names of the options that changed. Everything goes through the store, so the settings screen's
   *  UNDO CHANGES takes it back and the game's own systems pick the changes up in one rebuild. */
  applyPreset(key) {
    const P = PRESETS[key]; if (!P) return [];
    const before = { ...store.v }, changed = [];
    this.level = 0; this.caps.clear(); this.history.length = 0; this.upHold = UP_FIRST; // the governor starts again from the player's settings
    store.set('gfxPreset', P.base);
    for (const d of Object.values(DEF)) if (d.gfx && store.get(d.id) !== null) store.set(d.id, null); // (a preset sets every quality option: the old own choices go)
    for (const [id, v] of Object.entries(P.set)) {
      const d = DEF[id];
      if (d.gfx) { if (store.eff(id, P.base) !== v) store.set(id, v); } else store.set(id, v);
    }
    for (const id of Object.keys(store.v)) if (store.v[id] !== before[id] && DEF[id]?.label) changed.push(DEF[id].label);
    this.gfx.g.settings?.gfxSoon(); // (one rebuild, even when the governor's caps were all that changed)
    return changed;
  }

  // ---------------------------------------------------------------- the hardware, and what it suggests
  detect() {
    const gl = this.r.getContext(), cap = this.r.capabilities;
    let gpu = '';
    try { const e = gl.getExtension('WEBGL_debug_renderer_info'); gpu = e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)).replace(/^ANGLE \((.*)\)$/, '$1').replace(/ Direct3D.*$/, '').replace(/\s*\(0x[0-9a-f]+\)/gi, '').slice(0, 80) : ''; } catch { gpu = ''; }
    const k = Math.min(devicePixelRatio || 1, 2), px = Math.round(screen.width * k * screen.height * k);
    const info = {
      gpu: gpu || 'unknown graphics card', known: !!gpu, cores: navigator.hardwareConcurrency || 0, memory: navigator.deviceMemory || 0, // (the browser reports at most 8 GB, rounded to a power of two)
      maxTexture: cap.maxTextureSize, maxSamples: cap.maxSamples || 0, post: !!this.gfx.fx, shadows: !!this.gfx.shadows, pixels: px, screen: `${screen.width}×${screen.height}`, gpuTimer: !!this.timer,
    };
    let tier = 2;
    for (const [re, t] of GPU_TIER) if (gpu && re.test(gpu)) { tier = t; break; }
    const why = [];
    if (info.memory && info.memory <= 4) { tier -= 1; why.push('little memory'); }
    if (info.cores && info.cores <= 4) { tier -= 1; why.push('few processor threads'); }
    if (px > 2560 * 1440 * 1.2 && tier <= 2) { tier -= 1; why.push('a very high-resolution screen'); }
    if (!info.post) { tier = Math.min(tier, 1); why.push('no post-processing'); }
    info.software = GPU_TIER[0][0].test(gpu); // no graphics card: the processor draws
    info.tier = Math.max(0, Math.min(3, tier)); info.why = why;
    info.preset = this.recommend(info.tier);
    return info;
  }
  recommend(tier) { return tier <= 1 ? 'ultra' : tier === 2 ? 'balanced' : 'quality'; }
  /** The hardware estimate, nudged by what the game has actually measured so far at the settings in use. */
  suggestion() {
    let t = this.info.tier;
    const avg = this.sessionN > 240 ? this.sessionMs / this.sessionN : 0;
    if (avg > 28) t = Math.max(0, t - 1); else if (avg && avg < 11 && t === 2) t = 3;
    return { tier: t, preset: this.recommend(t), measured: avg || null };
  }
  /** "Analyse this PC": pick the preset the hardware (and the frames so far) suggest and apply it. */
  analyse() {
    const s = this.suggestion(), changed = this.applyPreset(s.preset);
    return { ...s, changed };
  }

  // ---------------------------------------------------------------- the governor
  setAdaptive(on) {
    this.adaptive = !!on; this.win = this.winN = this.slowRuns = this.fastRuns = 0;
    if (!on) this.release();
  }
  /** The player's own settings again, at once. */
  release() {
    if (!this.level && !this.caps.size) return;
    this.level = 0; this.caps.clear(); this.history.length = 0; this.upHold = UP_FIRST;
    this.gfx.apply(this.gfx.name, true);
  }
  /** The rung `level` is made of: the caps of the first `level` steps, together. */
  setLevel(level) {
    this.caps.clear();
    for (let i = 0; i < level; i++) { const [id, to] = LADDER[i]; const c = this.caps.get(id); this.caps.set(id, c === undefined ? to : lower(id, c, to)); }
    this.level = level;
    this.gfx.apply(this.gfx.name, true); // (keeps the dynamic resolution's step: a changed rung is not a restart of it)
  }
  /** Every rung at once (graphics.js rescue), and forgetting them again without a rebuild (the caller makes one). */
  lowest() { this.history.length = 0; this.history.push(LADDER.length); this.lastChange = performance.now(); this.setLevel(LADDER.length); }
  forget() { this.level = 0; this.caps.clear(); this.history.length = 0; this.upHold = UP_FIRST; }
  /** The next rung down that really lowers something (a rung for an option already at or below its cap is stepped over). */
  nextDown() {
    for (let i = this.level; i < LADDER.length; i++) {
      const [id, to] = LADDER[i], name = this.gfx.name, cur = this.eff(id, name);
      if (lower(id, cur, to) !== cur) return i + 1;
    }
    return 0;
  }
  /** Called once per frame with the frame's length. */
  govern(frame) {
    const g = this.gfx;
    if (!this.adaptive || g.g.state !== 'play' || g.skip || g.hold > 0) { this.win = this.winN = 0; return; }
    this.win += frame; this.winN++;
    if (this.win < WINDOW) return;
    const avg = this.win / this.winN, now = performance.now(); this.win = this.winN = 0;
    const cap = store.get('fpsLimit'), target = store.get('dynTarget'), budget = 1000 / (cap && cap < target ? cap : target);
    const resDone = !store.get('dynRes') || g.res >= 2 || limitedBy(this.gpuMs, avg) !== 'gpu'; // resolution has given what it cheaply can (80% of the pixels or fewer), or would not help
    const resFull = !store.get('dynRes') || g.res === 0;
    if (avg > budget * 1.15 && resDone) {
      this.fastRuns = 0;
      if (++this.slowRuns < 2 || now - this.lastChange < GAP) return;
      const next = this.nextDown(); if (!next) return;
      if (now - this.lastUp < 45000) this.upHold = Math.min(300000, this.upHold * 2); // the climb did not hold
      this.slowRuns = 0; this.lastChange = now; this.goodSince = 0; this.history.push(next);
      this.setLevel(next);
      g.g.hud?.toast('PERFORMANCE', 'adaptive quality lowered a setting to keep the game smooth');
    } else if (this.level > 0 && avg < budget * 0.8 && resFull) {
      this.slowRuns = 0; this.goodSince += WINDOW;
      if (this.goodSince < this.upHold || now - this.lastChange < GAP) return;
      this.goodSince = 0; this.lastChange = this.lastUp = now;
      this.setLevel(this.history.length > 1 ? (this.history.pop(), this.history[this.history.length - 1]) : (this.history.length = 0, 0));
    } else { this.slowRuns = 0; if (avg > budget * 0.95) this.goodSince = 0; }
  }
  /** What the governor has changed, for the monitor: [] when nothing. */
  lowered() {
    const name = this.gfx.name;
    return [...this.caps.keys()].filter((id) => this.eff(id, name) !== store.eff(id, name)).map((id) => `${DEF[id].label}: ${String(this.eff(id, name)).toUpperCase()}`);
  }

  // ---------------------------------------------------------------- the monitor
  /** One frame's length (ms, from the frame before): called by graphics.js every frame. */
  frame(ms) {
    this.ring[this.at] = ms; this.at = (this.at + 1) % RING; if (this.filled < RING) this.filled++;
    if (!this.gfx.skip && this.gfx.g.state === 'play') { this.sessionMs += ms; this.sessionN++; }
    this.govern(ms);
    if (!this.hinted && this.gfx.g.state === 'play' && (this.sessionN > 900 || this.sessionMs > 20000)) this.hint();
  }
  /** The JavaScript time of the whole frame (the game's updates and the submission of the picture): main.js measures it. */
  cpu(ms) { this.cpuMs += (ms - this.cpuMs) * 0.1; }

  /** A one-time pointer to this tab for a PC that looks low-end and still on the game's own settings. */
  hint() {
    this.hinted = true;
    let seen = false; try { seen = !!localStorage.getItem('islaRoja.perfHint'); localStorage.setItem('islaRoja.perfHint', '1'); } catch { /* nothing kept */ }
    if (seen || this.current() !== 'default') return;
    const avg = this.sessionMs / this.sessionN;
    if (this.info.tier <= 1 || avg > 30) this.gfx.g.hud?.toast('RUNNING SLOWLY?', 'Settings → Performance can tune the game for this PC');
  }

  /** Something shows the numbers (the settings screen's performance tab, the detailed overlay): the GPU timer only runs while one does. */
  want(who, on) { if (on) this.wants.add(who); else this.wants.delete(who); }

  /** The figures, worked out now (a few hundred numbers: only called when they are shown). */
  stats() {
    const n = this.filled, a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = this.ring[(this.at - n + i + RING) % RING];
    let sum = 0, worst = 0; for (let i = 0; i < n; i++) { sum += a[i]; if (a[i] > worst) worst = a[i]; }
    const avg = n ? sum / n : 0;
    a.sort(); const tail = Math.max(1, Math.ceil(n * 0.01)); let low = 0; for (let i = n - tail; i < n; i++) low += a[i];
    const i = this.r.info, g = this.gfx;
    return {
      fps: avg ? 1000 / avg : 0, ms: avg, low1: n ? 1000 / (low / tail) : 0, worst, cpu: this.cpuMs, gpu: this.gpuMs,
      session: this.sessionN ? 1000 / (this.sessionMs / this.sessionN) : 0,
      calls: i.render.calls, tris: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries,
      heap: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
      scale: Math.round(100 * g.pixelRatio() / Math.min(devicePixelRatio || 1, g.preset.pixel)), size: [g.r.domElement.width, g.r.domElement.height],
      level: g.preset.name, mode: this.current(), lowered: this.lowered(),
    };
  }

  // ---------------------------------------------------------------- the GPU timer (where the browser offers it)
  initGpuTimer() {
    this.timer = null; this.queries = []; this.open = null;
    try { const gl = this.r.getContext(); this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') || null; } catch { this.timer = null; }
  }
  /** Around the picture's whole draw. Only while something shows the figure. */
  gpuBegin() {
    if (!this.timer || !this.wants.size || this.open || this.queries.length > 3) return;
    const gl = this.r.getContext(); const q = gl.createQuery();
    gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q); this.open = q;
  }
  gpuEnd() {
    const gl = this.r.getContext();
    if (this.open) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.queries.push(this.open); this.open = null; }
    const q = this.queries[0]; if (!q) return;
    if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return;
    const bad = gl.getParameter(this.timer.GPU_DISJOINT_EXT);
    if (!bad) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpuMs = this.gpuMs === null ? ms : this.gpuMs + (ms - this.gpuMs) * 0.2; }
    gl.deleteQuery(q); this.queries.shift();
  }
  /** The recent frame times, oldest first, for the monitor's graph. */
  recent(n = 120) {
    const m = Math.min(n, this.filled), out = new Float32Array(m);
    for (let i = 0; i < m; i++) out[i] = this.ring[(this.at - m + i + RING) % RING];
    return out;
  }
}

export { TIERS };
