// What happens on the player's own screen when he is hurt: blood spatters on the lens and run down it, and when health is low the
// edges go red and pulse with a heartbeat that gets faster the closer he is to dying.
import { clamp } from './util.js';

const CSS = `
#lowhp { position: absolute; inset: 0; pointer-events: none; opacity: 0;
  background: radial-gradient(ellipse at center, rgba(120,0,10,0) 24%, rgba(160,4,18,.42) 60%, rgba(120,0,12,.82) 88%, rgba(60,0,6,.97) 100%); }
#bloodfx { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }`;
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);

export class ScreenFx {
  constructor(g) {
    this.g = g; this.splats = []; this.phase = 0; this.beatK = 0; this.shown = 0;
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    const root = document.getElementById('hud') || document.body;
    this.low = document.createElement('div'); this.low.id = 'lowhp';
    this.canvas = document.createElement('canvas'); this.canvas.id = 'bloodfx';
    root.prepend(this.canvas); root.prepend(this.low);
    this.ctx = this.canvas.getContext('2d');
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() { this.canvas.width = Math.max(2, innerWidth >> 1); this.canvas.height = Math.max(2, innerHeight >> 1); this.drawn = true; } // half resolution: it is blurry blood anyway

  /** Blood hits the lens: `amount` is how much damage was taken. */
  hit(amount) {
    const n = clamp(Math.round(1 + amount / 7), 1, 6), W = this.canvas.width, H = this.canvas.height;
    for (let i = 0; i < n; i++) {
      const edge = Math.random() < 0.55;
      this.splats.push({
        x: edge ? (Math.random() < 0.5 ? rnd(0.02, 0.3) : rnd(0.7, 0.98)) * W : rnd(0.15, 0.85) * W, y: rnd(0.05, 0.75) * H,
        r: rnd(0.025, 0.07) * H * (0.7 + amount / 40), age: 0, life: rnd(4.5, 7), drip: rnd(0.04, 0.2) * H, seed: Math.random() * 10,
        lobes: Array.from({ length: 5 + ((Math.random() * 4) | 0) }, () => ({ a: Math.random() * TAU, d: rnd(0.2, 0.9), s: rnd(0.35, 0.8) })),
      });
    }
    if (this.splats.length > 28) this.splats.splice(0, this.splats.length - 28);
    this.drawn = true;
  }

  update(dt, hp, dead = false) {
    // blood on the lens, slowly sliding down and drying out
    if (this.splats.length || this.drawn) {
      const c = this.ctx, W = this.canvas.width, H = this.canvas.height; c.clearRect(0, 0, W, H);
      for (const s of this.splats) {
        s.age += dt;
        const u = s.age / s.life, a = u < 0.75 ? 0.92 : 0.92 * (1 - (u - 0.75) / 0.25), run = Math.min(1, s.age / 2.2), slide = s.age * 3 * s.r / 30;
        const y = s.y + slide, dark = 1 - u * 0.35;
        c.globalAlpha = a; c.fillStyle = `rgb(${Math.round(120 * dark)},${Math.round(4 * dark)},${Math.round(9 * dark)})`;
        // the drip: a thin run down from the blot
        c.beginPath(); c.moveTo(s.x - s.r * 0.12, y); c.lineTo(s.x + s.r * 0.12, y); c.lineTo(s.x + s.r * 0.07, y + s.drip * run); c.lineTo(s.x - s.r * 0.07, y + s.drip * run); c.fill();
        c.beginPath(); c.arc(s.x, y + s.drip * run, s.r * 0.13, 0, TAU); c.fill();
        c.beginPath(); c.arc(s.x, y, s.r * 0.55, 0, TAU); c.fill();
        for (const l of s.lobes) { c.beginPath(); c.arc(s.x + Math.cos(l.a) * s.r * l.d, y + Math.sin(l.a) * s.r * l.d, s.r * l.s * 0.5, 0, TAU); c.fill(); }
        c.globalAlpha = a * 0.35; c.fillStyle = 'rgba(255,120,120,1)'; // a wet highlight
        c.beginPath(); c.arc(s.x - s.r * 0.2, y - s.r * 0.2, s.r * 0.12, 0, TAU); c.fill();
      }
      c.globalAlpha = 1;
      this.splats = this.splats.filter((s) => s.age < s.life);
      this.drawn = this.splats.length > 0;
    }
    // low health: red edges that throb with the pulse (lub-dub), faster as it gets worse
    const k = dead ? 1 : clamp((38 - hp) / 38, 0, 1);
    if (k > 0) {
      const rate = 1.0 + 1.5 * k, prev = this.phase;
      this.phase = (this.phase + dt * rate) % 1;
      if (this.phase < prev && hp > 0) this.g.sound?.heartbeat?.(k);
      const lub = Math.exp(-(((this.phase - 0.04) * 9) ** 2)), dub = 0.65 * Math.exp(-(((this.phase - 0.3) * 9) ** 2)), pulse = Math.max(lub, dub);
      this.shown = clamp(k * (0.3 + 0.7 * pulse) + (dead ? 0.2 : 0), 0, 1);
    } else this.shown += (0 - this.shown) * Math.min(1, dt * 3);
    if (Math.abs(this.shown - this.lastShown) > 0.004 || this.lastShown === undefined) { this.low.style.opacity = this.shown.toFixed(3); this.lastShown = this.shown; }
  }
}
