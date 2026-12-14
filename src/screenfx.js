// What happens on the player's own screen when he is hurt: a thin film of blood mists the edge of the lens on the side the shot came
// from and fades, and when health is low the edges go red and pulse with a heartbeat that gets faster the closer he is to dying.
// The blood stays out of the middle of the screen, is dark and half see-through, and there is never much of it at once: it should be
// felt more than seen.
import { clamp } from './util.js';
import { store } from './prefs.js';

const CSS = `
#lowhp { position: absolute; inset: 0; pointer-events: none; opacity: 0;
  background: radial-gradient(ellipse at center, rgba(150,0,12,.14) 0%, rgba(140,0,12,.1) 20%, rgba(170,4,18,.5) 58%, rgba(130,0,12,.86) 86%, rgba(60,0,6,.98) 100%); }
#bloodfx { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }`;
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; // roughly -1..1, most of it near 0

const MAX = 4;          // blood marks on the lens at once
const PEAK = 0.62;      // how strong a fresh one is (before the damage screen effects setting)
const SPRITES = 8;      // pre-drawn variants

/**
 * One mark of blood on the lens, drawn once at start: a soft smear with a feathered edge, uneven where the film is thinner, with a fine
 * mist of specks thrown out ahead of it. Dark (blood on glass with light behind it is nearly black-red), nothing bright, no round blobs.
 * The spray goes towards +x; the sprite is turned to point into the screen when it is used.
 */
function bloodSprite() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d'), soft = (cx, cy, r, rgb, a) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.55, `rgba(${rgb},${a * 0.45})`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill();
  };
  // it struck at (x0, y0) and was flung out in a fan towards +x
  const x0 = S * 0.14, y0 = S * 0.5, spread = rnd(0.4, 0.7), tilt = rnd(-0.2, 0.2), reach = rnd(0.62, 0.78) * S;
  const inFan = (t, w = 1) => { const a = tilt + gauss() * spread * w, d = t * reach; return [x0 + Math.cos(a) * d, y0 + Math.sin(a) * d]; };
  // the body: a soft, dense patch where it struck, thinning out across the fan
  for (let i = 0; i < 12; i++) soft(x0 + rnd(-0.02, 0.16) * S, y0 + gauss() * 0.06 * S, rnd(0.04, 0.085) * S, '58,2,4', 0.14);
  for (let i = 0; i < 55; i++) {
    const t = Math.random() ** 1.4, [px, py] = inFan(t, 0.8);
    soft(px, py, (1 - t * 0.65) * rnd(0.035, 0.085) * S, Math.random() < 0.5 ? '82,6,8' : '60,2,4', 0.09 + (1 - t) * 0.1);
  }
  for (let i = 0; i < 5; i++) soft(x0 + rnd(0, 0.06) * S, y0 + gauss() * 0.04 * S, rnd(0.03, 0.06) * S, '34,0,2', 0.2); // darkest where it is thickest
  // break it up: the film is uneven, thin in patches
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 70; i++) { const [px, py] = inFan(rnd(0.3, 1), 1.1); soft(px, py, rnd(2, 11), '0,0,0', rnd(0.15, 0.5)); } // (not where it struck: a hole there reads as a ring)
  x.globalCompositeOperation = 'source-over';
  // droplets: a scatter of small, varied drops across the fan, stretched the way they were flying, a little soft at the edge
  for (let i = 0; i < 26; i++) {
    const t = rnd(0.15, 1), a = tilt + gauss() * spread, d = t * reach, px = x0 + Math.cos(a) * d, py = y0 + Math.sin(a) * d;
    const r = rnd(0.8, 3.2) * (1.1 - t * 0.5);
    x.save(); x.translate(px, py); x.rotate(a); x.scale(rnd(1.2, 2.2), 1);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(44,1,3,${rnd(0.55, 0.85)})`); g.addColorStop(0.7, 'rgba(60,2,4,0.5)'); g.addColorStop(1, 'rgba(60,2,4,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill(); x.restore();
  }
  // mist: fine specks over the whole fan, thicker near where it struck
  for (let i = 0; i < 320; i++) {
    const t = Math.random() ** 0.8, [px, py] = inFan(t, 1.15), r = rnd(0.3, 1.1) * (1 - t * 0.4), a = rnd(0.2, 0.7) * (1 - t * 0.55);
    x.fillStyle = `rgba(${Math.random() < 0.5 ? '78,5,7' : '46,1,3'},${a})`; x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill();
  }
  return cv;
}

export class ScreenFx {
  constructor(g) {
    this.g = g; this.splats = []; this.phase = 0; this.beatK = 0; this.shown = 0;
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    const root = document.getElementById('hud') || document.body;
    this.low = document.createElement('div'); this.low.id = 'lowhp';
    this.canvas = document.createElement('canvas'); this.canvas.id = 'bloodfx';
    root.prepend(this.canvas); root.prepend(this.low);
    this.ctx = this.canvas.getContext('2d');
    this.sprites = Array.from({ length: SPRITES }, bloodSprite); this.lastSprite = -1;
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() { this.canvas.width = Math.max(2, innerWidth >> 1); this.canvas.height = Math.max(2, innerHeight >> 1); this.drawn = true; } // half resolution: it is soft blood anyway

  /**
   * Which way on the screen the shot came from, as an angle: 0 straight ahead (the top edge), +PI/2 the right, PI behind (the bottom).
   * Null when it is not known.
   */
  screenAngle(from) {
    const cam = this.g.combat?.camera, P = this.g.playerPos?.();
    if (!from || !cam || !P) return null;
    const dx = from.x - P.x, dz = from.z - P.z; if (dx * dx + dz * dz < 1e-4) return null;
    const e = cam.matrixWorld.elements, rx = e[0], rz = e[2], fx = -e[8], fz = -e[10]; // the camera's right and forward on the ground
    return Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
  }

  /** Blood hits the lens: `amount` is how much damage was taken, `from` ({ x, z }, optional) where it came from. */
  hit(amount, from = null) {
    const fx = store.get('screenFx') / 100; if (fx <= 0) return; // the damage screen effects setting
    const W = this.canvas.width, H = this.canvas.height, side = this.screenAngle(from);
    const n = amount * fx >= 22 ? 2 : 1; // one mark a hit; a heavy hit two
    for (let i = 0; i < n; i++) {
      // a spot on the edge of the frame, on the side it came from (or anywhere round the edge), never in the middle
      const ang = (side ?? Math.random() * TAU) + rnd(-0.45, 0.45) + (i ? rnd(-0.6, 0.6) : 0);
      const ux = Math.sin(ang), uy = -Math.cos(ang), m = Math.max(Math.abs(ux), Math.abs(uy)), k = rnd(0.86, 1.04) / m;
      const px = (0.5 + ux * 0.5 * k) * W, py = (0.5 + uy * 0.5 * k) * H;
      let sp = (Math.random() * SPRITES) | 0; if (sp === this.lastSprite) sp = (sp + 1) % SPRITES; this.lastSprite = sp;
      this.splats.push({
        x: px, y: py, sp, rot: Math.atan2(0.5 * H - py, 0.5 * W - px) + rnd(-0.5, 0.5), // sprayed in from the edge, towards the middle
        size: rnd(0.3, 0.42) * H * (0.8 + Math.min(amount, 40) / 100), flip: Math.random() < 0.5 ? -1 : 1,
        peak: PEAK * clamp(0.55 + amount / 40, 0.55, 1) * fx, age: 0, life: rnd(2.8, 3.8), slide: rnd(0.004, 0.012) * H,
      });
    }
    if (this.splats.length > MAX) this.splats.splice(0, this.splats.length - MAX);
    this.drawn = true;
  }

  update(dt, hp, dead = false) {
    // blood on the lens: in at once, a moment where it is, then thinning away; it creeps a little way down as it goes
    if (this.splats.length || this.drawn) {
      const c = this.ctx, H = this.canvas.height; c.clearRect(0, 0, this.canvas.width, H);
      for (const s of this.splats) s.age += dt;
      this.splats = this.splats.filter((s) => s.age < s.life); // (gone ones are dropped before drawing: the canvas was just cleared, so nothing of them is left)
      for (const s of this.splats) {
        const u = Math.min(1, s.age / s.life), a = s.peak * Math.min(1, s.age / 0.06) * (u < 0.3 ? 1 : Math.max(0, 1 - (u - 0.3) / 0.7) ** 1.6);
        if (!(a > 0.003)) continue; // (also never draw with a NaN alpha: the canvas ignores it and draws at full strength)
        c.save(); c.globalAlpha = a; c.translate(s.x, s.y + s.slide * s.age); c.rotate(s.rot); c.scale(1, s.flip);
        c.drawImage(this.sprites[s.sp], -s.size * 0.2, -s.size * 0.5, s.size, s.size); // (where it struck, 14% across the sprite, sits just off the edge)
        c.restore();
      }
      this.drawn = this.splats.length > 0; // (when the last one goes, this frame has already cleared the canvas)
    }
    // low health: red edges that throb with the pulse (lub-dub), faster as it gets worse
    const fxK = store.get('screenFx') / 100, calm = store.get('reduceFlash'); // the damage screen effects and reduce flashing settings
    const k = (dead ? 1 : clamp((38 - hp) / 38, 0, 1)) * (fxK > 0 ? 1 : 0);
    if (k > 0 && calm) { // reduced flashing: a steady red edge that deepens as health falls, no throb (the heartbeat is still heard)
      const rate = 1.0 + 1.5 * k, prev = this.phase; this.phase = (this.phase + dt * rate) % 1;
      if (this.phase < prev && hp > 0) this.g.sound?.heartbeat?.(k);
      const want = clamp(0.2 + k * 0.45, 0, 1) * Math.min(1, k * 6) * fxK; this.shown += (want - this.shown) * Math.min(1, dt * 2);
    } else if (k > 0) {
      const rate = 1.0 + 1.5 * k, prev = this.phase;
      this.phase = (this.phase + dt * rate) % 1;
      if (this.phase < prev && hp > 0) this.g.sound?.heartbeat?.(k);
      const lub = Math.exp(-(((this.phase - 0.04) * 9) ** 2)), dub = 0.65 * Math.exp(-(((this.phase - 0.3) * 9) ** 2)), pulse = Math.max(lub, dub);
      this.shown = clamp(0.22 + k * (0.15 + 0.85 * pulse) + (dead ? 0.2 : 0), 0, 1) * Math.min(1, k * 6) * fxK; // red edges flash with each beat; the whole screen flushes at the peak
    } else this.shown += (0 - this.shown) * Math.min(1, dt * 3);
    if (Math.abs(this.shown - this.lastShown) > 0.004 || this.lastShown === undefined) { this.low.style.opacity = this.shown.toFixed(3); this.lastShown = this.shown; }
  }
}
