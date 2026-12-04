// Visual sound cues (an accessibility setting): what can be heard is also shown. Gunfire, explosions and police sirens nearby show as a small
// marker round the middle of the screen, on the side the sound comes from, with what it is; it fades as the sound dies. The player's own
// shots are not shown (he knows he fired).
import { angleWrap } from './util.js';

const CSS = `
#cues { position: absolute; inset: 0; pointer-events: none; z-index: 4; }
#cues .cue { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 2px;
  font: 600 calc(11px * var(--hud-k, 1)) Oswald, sans-serif; letter-spacing: .14em; color: #f6e3b4; text-shadow: 0 1px 3px rgba(0,0,0,.9); transition: opacity .25s; }
#cues .cue i { display: block; width: 0; height: 0; border-left: 7px solid transparent; border-right: 7px solid transparent; border-bottom: 12px solid currentColor;
  filter: drop-shadow(0 1px 2px rgba(0,0,0,.8)); }
#cues .cue.boom { color: #ffb347; } #cues .cue.siren { color: #7fc8ff; } #cues .cue.gun { color: #ff7a6b; }
html.hc #cues .cue { color: #fff; font-weight: 700; }`;
const LABEL = { gun: 'GUNFIRE', boom: 'EXPLOSION', siren: 'SIREN' };
const LIFE = { gun: 1.6, boom: 2.4, siren: 0.8 };
const RANGE = { gun: 140, boom: 260, siren: 120 };

export class Cues {
  constructor(G) {
    this.g = G; this.on = false; this.list = []; this.sirenT = 0;
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    this.root = Object.assign(document.createElement('div'), { id: 'cues' });
    (document.getElementById('hud') || document.body).append(this.root);
  }
  enable(v) { this.on = !!v; if (!v) { for (const c of this.list) c.el.remove(); this.list.length = 0; } }

  /** A sound at (x, z): 'gun', 'boom' or 'siren'. The same sound from about the same place refreshes its marker instead of adding another. */
  add(x, z, kind) {
    if (!this.on || !LABEL[kind]) return;
    const P = this.g.playerPos?.(); if (!P || Math.hypot(x - P.x, z - P.z) > RANGE[kind]) return;
    const same = this.list.find((c) => c.kind === kind && Math.hypot(c.x - x, c.z - z) < 25);
    if (same) { same.x = x; same.z = z; same.t = 0; return; }
    if (this.list.length >= 6) { this.list[0].el.remove(); this.list.shift(); }
    const el = document.createElement('div'); el.className = `cue ${kind}`; el.innerHTML = `<i></i><span>${LABEL[kind]}</span>`;
    this.root.append(el);
    this.list.push({ x, z, kind, t: 0, el });
  }

  update(dt) {
    if (!this.on) return;
    const G = this.g, P = G.playerPos(), yaw = G.rig.yaw;
    // the sirens of the police cars nearby, twice a second
    if ((this.sirenT -= dt) <= 0) { this.sirenT = 0.5; for (const c of G.police.cops) if (c.car.siren) this.add(c.car.x, c.car.z, 'siren'); }
    const rx = Math.min(innerWidth, innerHeight) * 0.3, ry = rx * 0.85;
    for (const c of this.list) {
      c.t += dt;
      const r = angleWrap(Math.atan2(c.x - P.x, c.z - P.z) - yaw); // 0 ahead, positive to the left
      const near = 1 - Math.min(1, Math.hypot(c.x - P.x, c.z - P.z) / RANGE[c.kind]);
      const x = -Math.sin(r) * rx, y = -Math.cos(r) * ry;
      c.el.style.transform = `translate(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px))`;
      c.el.firstChild.style.transform = `rotate(${(-r * 180 / Math.PI).toFixed(1)}deg)`;
      c.el.style.opacity = String(Math.max(0, Math.min(1, (1 - c.t / LIFE[c.kind]) * 1.5)) * (0.55 + 0.45 * near));
    }
    for (const c of this.list) if (c.t >= LIFE[c.kind]) c.el.remove();
    this.list = this.list.filter((c) => c.t < LIFE[c.kind]);
  }
}
