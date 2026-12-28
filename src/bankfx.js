// The bank's alarm (bank.js): what it looks and sounds like. Places are given in the bank's own frame [x, y] with a height over its floor.
import * as THREE from 'three';
import { renderBell } from './alarmbell.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** The bank's alarm, as of 1970: electric bells, red gongs on the walls with a hammer beating them, inside and over the street.
 *  The sound is one second of it (alarmbell.js) going round; it comes muffled through the walls and fades with distance. */
export class AlarmBell {
  /** `spots`: [x, y, height, 'in' | 'out'] on walls that face the street (-y). */
  constructor(bank, spots) {
    this.bank = bank; this.left = 0; this.flip = false; this.voices = null;
    const steel = new THREE.MeshStandardMaterial({ color: 0x2b2a27, roughness: 0.6, metalness: 0.4 });
    const enamel = new THREE.MeshStandardMaterial({ color: 0x8f1d14, roughness: 0.32, metalness: 0.45 });
    const brass = new THREE.MeshStandardMaterial({ color: 0x9a7a34, roughness: 0.35, metalness: 0.8 });
    const plate = new THREE.BoxGeometry(0.3, 0.42, 0.05), boss = new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10);
    const gong = new THREE.SphereGeometry(0.19, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2); gong.rotateX(Math.PI / 2); gong.scale(1, 1, 0.5); boss.rotateX(Math.PI / 2);
    const rod = new THREE.BoxGeometry(0.018, 0.13, 0.018); rod.translate(0, 0.065, 0);
    const knob = new THREE.SphereGeometry(0.03, 8, 6);
    this.hammers = [];
    this.bells = spots.map(([x, y, z]) => {
      const g = new THREE.Group(), [X, Z] = bank.W(x, y);
      const put = (geo, mat, px, py, pz, on = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.name = 'bank alarm bell'; on.add(m); return m; };
      put(plate, steel, 0, -0.06, 0.025); put(gong, enamel, 0, 0, 0.06); put(boss, brass, 0, 0, 0.16);
      const arm = new THREE.Group(); arm.position.set(0.06, -0.31, 0.09); g.add(arm);
      put(rod, steel, 0, 0, 0, arm); put(knob, brass, 0, 0.13, 0, arm);
      this.hammers.push(arm);
      g.position.set(X, bank.top + z, Z); g.rotation.y = bank.heading(0, -1);
      bank.G.scene.add(g); return g;
    });
    this.where = spots.map((s) => s[3]);
  }

  get on() { return this.left > 0; }
  /** Ring for `seconds` (or for what is left, if that is longer). */
  ring(seconds) { this.left = Math.max(this.left, seconds); }
  stop() {
    this.left = 0;
    for (const h of this.hammers) h.rotation.z = 0;
    for (const v of this.voices || []) { v.src.stop(); v.gain.disconnect(); }
    this.voices = null;
  }
  /** `d`: how far he is from the bank; `inside`: he is in it. */
  update(dt, d, inside) {
    for (const g of this.bells) g.visible = d < 80;
    if (!this.on) return;
    if ((this.left -= dt) <= 0 || d > 240) { this.stop(); return; }
    this.flip = !this.flip;
    for (const h of this.hammers) h.rotation.z = this.flip ? 0.2 : 0;
    const S = this.bank.G.sound, C = S.ctx; if (!C) return;
    const t = C.currentTime;
    if (!this.voices) {
      const loop = (this.loop ||= bellBuffer(C));
      this.voices = [['in', 1], ['out', 0.87]].map(([where, rate]) => {   // (two gongs, not of one pitch)
        const src = C.createBufferSource(), tone = C.createBiquadFilter(), gain = C.createGain();
        src.buffer = loop; src.loop = true; src.playbackRate.value = rate; tone.type = 'lowpass'; gain.gain.value = 0;
        src.connect(tone).connect(gain).connect(S.dst); src.start(t, Math.random());
        return { where, src, tone, gain };
      });
    }
    const near = clamp(1 - d / 170) / (1 + (d / 32) ** 2);
    for (const v of this.voices) {
      const own = v.where === (inside ? 'in' : 'out');   // (the one on his side of the wall, clear; the other through it)
      const level = own ? (inside ? 0.24 : 0.3 * near) : (inside ? 0.05 : 0.07 * near);
      v.tone.frequency.setTargetAtTime(own ? (inside ? 9000 : 1200 + 6500 / (1 + d / 30)) : 750, t, 0.08);
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(level, t, 0.03);
      v.gain.gain.setTargetAtTime(0, t + 0.3, 0.08);   // (no more frames, the game is paused or put away: it falls quiet by itself)
    }
  }
}

function bellBuffer(C) {
  const data = renderBell(C.sampleRate), b = C.createBuffer(1, data.length, C.sampleRate);
  b.copyToChannel(data, 0);
  return b;
}
