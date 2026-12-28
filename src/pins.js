// Pins: the hospital, the gun shop, the police station and El Capitolio, each with its own colour and symbol, on the minimap (pinned to its rim when far away, like the player's
// marks), on the city plan with its name, and floating above the place itself in the world, big enough to be seen from across the city. Every other marker in the game
// has a colour of its own too (blue: the player's marks, gold or red: the mission, green: refuges, red and blue: police), so none of these is one of those.
import * as THREE from 'three';
import { ground } from './ground.js';
import { clamp } from './util.js';

export const PIN_DEFS = [
  { id: 'hospital', name: 'HOSPITAL', color: '#ff2d6f', glyph: 'cross' },     // rose
  { id: 'gunshop', name: 'ARMERÍA', color: '#ff8a00', glyph: 'gun' },          // orange
  { id: 'police', name: 'POLICÍA', color: '#17358a', glyph: 'star' },          // navy, with a star
  { id: 'capitolio', name: 'EL CAPITOLIO', color: '#8a4dff', glyph: 'dome' },  // violet
  { id: 'bank', name: 'BANCO', color: '#00857a', glyph: 'bank' },              // teal, with a portico
];

/** A pin, tip at (x, y): a teardrop in `color` with a white disc and the place's symbol. `k` scales it (1 = 18 px tall head and a 28 px pin). */
export function drawPin(ctx, x, y, color, glyph, k = 1) {
  const r = 10.5 * k, cy = y - 19 * k;
  ctx.save(); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - r * 0.35, y - 8 * k, x - r, cy + r * 0.9, x - r, cy); ctx.arc(x, cy, r, Math.PI, 0); ctx.bezierCurveTo(x + r, cy + r * 0.9, x + r * 0.35, y - 8 * k, x, y); ctx.closePath();
  ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = '#17140f'; ctx.lineWidth = Math.max(1.4, 2 * k); ctx.stroke();
  ctx.fillStyle = '#fbf8ef'; ctx.beginPath(); ctx.arc(x, cy, r * 0.68, 0, 7); ctx.fill();
  ctx.fillStyle = color; const u = r * 0.68;
  if (glyph === 'cross') { ctx.fillRect(x - u * 0.2, cy - u * 0.62, u * 0.4, u * 1.24); ctx.fillRect(x - u * 0.62, cy - u * 0.2, u * 1.24, u * 0.4); }
  else if (glyph === 'gun') { ctx.fillRect(x - u * 0.7, cy - u * 0.38, u * 1.35, u * 0.36); ctx.fillRect(x - u * 0.62, cy - u * 0.05, u * 0.5, u * 0.22); ctx.beginPath(); ctx.moveTo(x - u * 0.15, cy - u * 0.05); ctx.lineTo(x + u * 0.28, cy - u * 0.05); ctx.lineTo(x + u * 0.12, cy + u * 0.62); ctx.lineTo(x - u * 0.28, cy + u * 0.62); ctx.closePath(); ctx.fill(); }
  else if (glyph === 'star') { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = Math.PI * i / 5, q = u * (i % 2 ? 0.33 : 0.86); ctx.lineTo(x + Math.sin(a) * q, cy - Math.cos(a) * q); } ctx.closePath(); ctx.fill(); }
  else if (glyph === 'bank') { ctx.beginPath(); ctx.moveTo(x - u * 0.72, cy - u * 0.24); ctx.lineTo(x, cy - u * 0.68); ctx.lineTo(x + u * 0.72, cy - u * 0.24); ctx.closePath(); ctx.fill(); for (const k of [-0.5, -0.1, 0.3]) ctx.fillRect(x + u * k, cy - u * 0.12, u * 0.2, u * 0.56); ctx.fillRect(x - u * 0.68, cy + u * 0.48, u * 1.36, u * 0.16); }
  else { ctx.beginPath(); ctx.arc(x, cy + u * 0.18, u * 0.52, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.fillRect(x - u * 0.64, cy + u * 0.18, u * 1.28, u * 0.3); ctx.fillRect(x - u * 0.7, cy + u * 0.52, u * 1.4, u * 0.14); ctx.fillRect(x - u * 0.05, cy - u * 0.62, u * 0.1, u * 0.3); }
  ctx.restore();
}

export class Pins {
  constructor(G) {
    this.g = G; this.list = []; this.t = 0;
    const c = G.city, s = c.sites || {};
    const cap = c.buildings.find((b) => b.name === 'EL CAPITOLIO');
    const at = {
      hospital: s.hospital && { x: s.hospital.cx, z: s.hospital.cz, top: 20 },
      gunshop: s.shop && { x: s.shop.cx, z: s.shop.cz, top: 16 },
      police: s.station && { x: s.station.cx, z: s.station.cz, top: 24 },
      bank: s.bank && { x: s.bank.cx, z: s.bank.cz, top: 26 },
      capitolio: cap && { x: (cap.x0 + cap.x1) / 2, z: (cap.z0 + cap.z1) / 2, top: Math.max(0, (cap.h || 94) - ground.y((cap.x0 + cap.x1) / 2, (cap.z0 + cap.z1) / 2)) + 14 },
    };
    for (const d of PIN_DEFS) {
      const p = at[d.id]; if (!p) continue;
      const base = ground.y(p.x, p.z), cv = document.createElement('canvas'); cv.width = 256; cv.height = 320;
      const g = cv.getContext('2d'); drawPin(g, 128, 232, d.color, d.glyph, 6.2);
      g.font = '700 40px Oswald, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 7; g.lineJoin = 'round';
      g.strokeStyle = '#17140f'; g.strokeText(d.name, 128, 284); g.fillStyle = '#fbf8ef'; g.fillText(d.name, 128, 284);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }));
      sprite.center.set(0.5, 0.275);   // (the tip of the pin, in the picture, is what stands at the spot)
      sprite.renderOrder = 6; sprite.frustumCulled = false;
      G.scene.add(sprite);
      this.list.push({ ...d, x: p.x, z: p.z, y: base + p.top, sprite });
    }
  }

  /** Every frame: each world pin hangs over its place, bobbing a little, at a size that stays readable from far off (and goes when the player is there). */
  update(dt, cam) {
    this.t += dt;
    for (const p of this.list) {
      const d = Math.hypot(p.x - cam.position.x, p.z - cam.position.z, (p.y - cam.position.y) * 0.5);
      const s = clamp(d * 0.07, 4.5, 46);
      p.sprite.visible = d > 26;
      p.sprite.position.set(p.x, p.y + Math.sin(this.t * 1.6 + p.x) * s * 0.04, p.z);
      p.sprite.scale.set(s * 0.8, s, 1);
    }
  }
}
