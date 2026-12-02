// The settings screen (index.html #settings): master volume, voices, subtitles, mouse speed, HUD size and the frame counter.
// The graphics level is drawn by graphics.js into the same screen. Sliders are rows of cartridges: click or drag along them.
// What is chosen here is kept in localStorage and applied at start-up.
import { STEPS } from './radio.js';

const KEY = 'islaRoja.settings';
const HUD_SIZES = [0.8, 0.9, 1, 1.15, 1.3];
const DEFAULTS = { sens: 5, hud: 3, vol: 10, fps: false };

function slider(el, count, min, getValue, setValue, text) {
  el.innerHTML = '<i class="cart"></i>'.repeat(count) + '<b></b>';
  const carts = [...el.querySelectorAll('.cart')], out = el.querySelector('b');
  const paint = () => { const v = getValue(); carts.forEach((c, i) => c.classList.toggle('on', i < v)); out.textContent = text(v); };
  const pick = (e) => {
    const a = carts[0].getBoundingClientRect(), z = carts[count - 1].getBoundingClientRect();
    const v = Math.max(min, Math.min(count, Math.round(((e.clientX - a.left) / (z.right - a.left)) * count)));
    if (v !== getValue()) setValue(v);
    paint();
  };
  let down = false;
  el.addEventListener('pointerdown', (e) => { down = true; el.setPointerCapture(e.pointerId); pick(e); });
  el.addEventListener('pointermove', (e) => { if (down) pick(e); });
  el.addEventListener('pointerup', () => { down = false; });
  el.addEventListener('pointercancel', () => { down = false; });
  return paint;
}

function pills(el, labels, getValue, setValue) {
  el.innerHTML = labels.map((l) => `<button class="pill">${l}</button>`).join('');
  const buttons = [...el.querySelectorAll('button')];
  buttons.forEach((b, i) => b.addEventListener('click', () => { setValue(i); paint(); }));
  const paint = () => buttons.forEach((b, i) => b.classList.toggle('on', i === getValue()));
  return paint;
}

export class Settings {
  constructor(G) {
    this.g = G;
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* no storage: the defaults */ }
    this.v = { ...DEFAULTS, ...saved };
    const $ = (id) => document.getElementById(id), save = () => { try { localStorage.setItem(KEY, JSON.stringify(this.v)); } catch { /* fine */ } };
    this.paints = [
      slider($('set-vol'), 10, 0, () => this.v.vol, (v) => { this.v.vol = v; G.sound.setVolume(v / 10); save(); }, (v) => (v ? `${v * 10}%` : 'OFF')),
      slider($('set-sens'), 10, 1, () => this.v.sens, (v) => { this.v.sens = v; save(); }, (v) => `${v}`),
      slider($('set-hud'), HUD_SIZES.length, 1, () => this.v.hud, (v) => { this.v.hud = v; save(); G.gfx?.resize(); }, (v) => `${Math.round(HUD_SIZES[v - 1] * 100)}%`),
      pills($('set-voice'), STEPS, () => G.comms.voice.step, (i) => G.comms.voice.setStep(i)),
      pills($('set-subs'), ['OFF', 'ON'], () => (G.comms.subs ? 1 : 0), (i) => G.comms.setSubs(i === 1)),
      pills($('set-fps'), ['OFF', 'ON'], () => (G.gfx.showFps ? 1 : 0), (i) => { this.v.fps = i === 1; save(); G.gfx.setFps(this.v.fps); }),
    ];
    G.sound.setVolume(this.v.vol / 10);
    if (this.v.fps) G.gfx.setFps(true);
    this.refresh();
  }

  /** How fast the mouse turns the camera: 1 is slow, 5 the usual, 10 fast. */
  get sensK() { return 0.5 + (this.v.sens - 1) * 0.125; }
  /** How big the HUD is, on top of the screen's own size. */
  get hudK() { return HUD_SIZES[this.v.hud - 1] || 1; }

  /** Show what is set now (the screen is about to open, or something changed from a key). */
  refresh() { for (const p of this.paints || []) p(); this.g.gfx?.drawMenu(); }
}
