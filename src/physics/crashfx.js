// The Audio and Visual Damage Manager: what a crash throws up and sounds like, each thing where the metal really met and as much of it as the blow was worth.
//   an impact    sparks and flakes of paint off metal, dust and chips off stone, splinters off wood; the bang itself is carsound.js crash()
//   scraping     sparks along the line of contact, by the power that goes into it (contact.js works it out)
//   what breaks  a lamp's glass, a burst radiator and its steam, a bumper or an exhaust dragging along the road, a panel clattering down it
// Particles come out of fx.js's two pools and nothing here adds a draw call; loose panels are bodies.js. The sounds are the kits that are there already.
import { clamp } from '../util.js';
import { surface } from '../fx.js';
import { heard } from './parts.js';
import { onTorn } from '../cardamage.js';
import { landings } from './rollover.js';
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a), NEAR = 90, HISS = new THREE.Vector3();
export class CrashFx {
  constructor(g) { this.g = g; this.quiet = new Map(); this.count = { sparks: 0, dust: 0 }; onTorn((...a) => this.broke(...a)); heard.hit = (b, v) => this.clatter(b, v); landings.on = (...a) => this.landing(...a); }
  /** A car that is rolling over comes down on part of itself (rollover.js). */
  landing(c, x, y, z, v, kind) {
    if (this.dist(x, z) > NEAR) return; const k = clamp(v / 9, 0, 1); this.dust(x, y, z, Math.round(2 + 8 * k), c.vx * 0.3, c.vz * 0.3, [0.5, 0.46, 0.4], 1, 0.22);
    if (kind === 'wheel') { this.play('Pothole', x, z, 0.25 + 0.4 * k, {}, 0.15); return; } this.sparks(x, y + 0.05, z, Math.round(4 + 22 * k), c.vx * 0.5, 1, c.vz * 0.5, 2.4); this.play(v > 6 ? 'Crash_4_Hard' : v > 3.5 ? 'Crash_3_Hit' : 'Crash_2_Bump', x, z, 0.3 + 0.6 * k, {}, 0.18);
  }
  dist(x, z) { const p = this.g.playerPos?.() || { x: 0, z: 0 }; return Math.hypot(x - p.x, z - p.z); }
  /** One of the car kits' sounds at a place; `every`: no more often than that (s). */
  play(name, x, z, gain, o = {}, every = 0.07) { const t = performance.now() / 1000; if (t - (this.quiet.get(name) || -9) < every) return; this.quiet.set(name, t); this.g.sound?.cars?.play?.(name, { x, z, gain, ...o }); }
  sparks(x, y, z, n, vx, vy, vz, spread, size = 1) {
    this.count.sparks += n; for (; n > 0; n--) this.g.fx.drops.emit({ x: x + rnd(-0.08, 0.08), y: y + rnd(-0.08, 0.08), z: z + rnd(-0.08, 0.08), vx: vx + rnd(-spread, spread), vy: vy + rnd(-0.4, 1) * spread, vz: vz + rnd(-spread, spread), life: rnd(0.16, 0.6), s0: rnd(0.018, 0.038) * size, s1: 0.008, a: 1, r: 1, g: rnd(0.55, 0.85), b: rnd(0.18, 0.4), grav: 9.8, drag: 0.6, kind: 2 });
  }
  dust(x, y, z, n, vx, vz, shade, size = 1, a = 0.3) {
    this.count.dust += n; const [r, g, b] = shade; for (; n > 0; n--) this.g.fx.smoke.emit({ x: x + rnd(-0.3, 0.3), y: y + rnd(-0.25, 0.3), z: z + rnd(-0.3, 0.3), vx: vx + rnd(-1.1, 1.1), vy: rnd(0.1, 1.1), vz: vz + rnd(-1.1, 1.1), life: rnd(0.8, 2.1), s0: 0.22 * size, s1: rnd(0.9, 1.9) * size, a: a * rnd(0.6, 1), r, g, b, drag: 2.2, rise: 0.05 });
  }
  chips(x, y, z, n, vx, vz, colour, size = 1) { const [r, g, b] = colour; for (; n > 0; n--) this.g.fx.drops.emit({ x, y: y + rnd(-0.2, 0.2), z, vx: vx + rnd(-2.6, 2.6), vy: rnd(0.4, 3.6), vz: vz + rnd(-2.6, 2.6), life: rnd(0.5, 1.3), s0: rnd(0.02, 0.05) * size, a: 1, r: r * rnd(0.7, 1.1), g: g * rnd(0.7, 1.1), b: b * rnd(0.7, 1.1), grav: 9.8, drag: 0.5, kind: 2 }); }
  /** A crash of `v` m/s at `at` (car.impactAt). */
  impact(c, v, at) {
    if (!at || at.x === undefined || this.dist(at.x, at.z) > NEAR) return; const y = surface.car(c.x, c.z) + 0.6, k = clamp((v - 2) / 18, 0, 1.2), nx = at.nx || 0, nz = at.nz || 0, wall = c.impactKind !== 'car', bx = c.vx * 0.3 + nx * 2, bz = c.vz * 0.3 + nz * 2;
    if (v > 4) this.sparks(at.x, y, at.z, Math.round(4 + 34 * k), bx, 1, bz, 1.5 + 4 * k);
    if (v > 3) this.chips(at.x, y, at.z, Math.round(3 + 16 * k), bx, bz, this.paint(c));
    if (wall && c.struck === 'tree') { this.chips(at.x, y, at.z, Math.round(4 + 18 * k), bx, bz, [0.34, 0.24, 0.14], 1.5); this.dust(at.x, y, at.z, Math.round(2 + 6 * k), bx * 0.4, bz * 0.4, [0.42, 0.36, 0.26], 0.8, 0.22); }
    else if (wall && c.struck !== 'post') { this.dust(at.x, y, at.z, Math.round(2 + 17 * k), bx * 0.5, bz * 0.5, [0.62, 0.57, 0.5], 0.8 + 0.8 * k, 0.2 + 0.25 * k); this.chips(at.x, y, at.z, Math.round(3 + 14 * k), bx, bz, [0.6, 0.55, 0.47], 1.4); }
    else this.dust(at.x, y - 0.3, at.z, Math.round(1 + 6 * k), bx * 0.4, bz * 0.4, [0.36, 0.33, 0.3], 0.8, 0.16);
  }
  /** What a bullet or a blow knocks off at one spot: `kind` 'paint' (sheet metal with paint on), 'steel', 'glass', 'dust', 'cut' or 'blade' (a machete on paint, on chrome). `n`: the way out of the metal; `k` how much. Less of it further off, nothing past sixty metres. */
  spall(at, n, kind, car, k = 1) {
    const d = this.dist(at.x, at.z); if (d > 60 || !n) return; k *= d < 18 ? 1 : d < 35 ? 0.55 : 0.25; const { drops, smoke } = this.g.fx, x = at.x + n.x * 0.015, y = at.y + n.y * 0.015, z = at.z + n.z * 0.015, n0 = (v) => Math.floor(v * k + Math.random());
    const spark = (c, v, long) => { this.count.sparks += c; for (; c > 0; c--) { const s = v * rnd(0.35, 1); drops.emit({ x, y, z, vx: n.x * s + rnd(-1, 1) * v * 0.55, vy: n.y * s + rnd(-0.3, 0.8) * v * 0.5, vz: n.z * s + rnd(-1, 1) * v * 0.55, life: rnd(0.08, 0.26) * long, s0: rnd(0.01, 0.02), s1: 0.005, a: 1, r: 1, g: rnd(0.6, 0.88), b: rnd(0.25, 0.5), grav: 9.8, drag: 1, kind: 2 }); } };
    const flakes = (c, col, v, size) => { for (; c > 0; c--) drops.emit({ x, y, z, vx: n.x * rnd(0.4, 1) * v + rnd(-0.5, 0.5) * v, vy: n.y * v + rnd(0, 0.8) * v, vz: n.z * rnd(0.4, 1) * v + rnd(-0.5, 0.5) * v, life: rnd(0.35, 0.8), s0: rnd(0.008, 0.018) * size, a: 1, r: col[0] * rnd(0.75, 1.1), g: col[1] * rnd(0.75, 1.1), b: col[2] * rnd(0.75, 1.1), grav: 9.8, drag: 0.6, kind: 2 }); };
    const puff = (c, col, a, s) => { for (; c > 0; c--) smoke.emit({ x, y, z, vx: n.x * rnd(0.3, 1), vy: n.y * 0.4 + rnd(0, 0.35), vz: n.z * rnd(0.3, 1), life: rnd(0.25, 0.6), s0: 0.03, s1: s * rnd(0.7, 1.2), a, r: col[0], g: col[1], b: col[2], drag: 3, rise: 0.05 }); };
    if (kind === 'paint') { spark(n0(4), 4.5, 1); flakes(n0(3.5), this.paint(car), 2.2, 1); puff(n0(1.1), [0.55, 0.53, 0.5], 0.22, 0.2); }
    else if (kind === 'steel') { spark(n0(8), 5.5, 1.15); puff(n0(0.7), [0.5, 0.5, 0.5], 0.16, 0.16); }
    else if (kind === 'glass') { flakes(n0(9), [0.82, 0.9, 0.9], 1.9, 0.9); puff(n0(1), [0.8, 0.84, 0.84], 0.16, 0.18); }
    else if (kind === 'cut') { spark(n0(3), 2.8, 0.8); flakes(n0(5), this.paint(car), 1.5, 0.9); }
    else if (kind === 'blade') spark(n0(8), 3.4, 1);
    else if (kind === 'dust') puff(n0(3), [0.5, 0.46, 0.4], 0.14, 0.3);
  }
  /** Bits of a tyre. */
  rubber(at, dir, n) { if (this.dist(at.x, at.z) > 50) return; for (; n > 0; n--) this.g.fx.drops.emit({ x: at.x, y: at.y, z: at.z, vx: -(dir?.x || 0) * rnd(0.4, 1.8) + rnd(-0.8, 0.8), vy: rnd(0.3, 1.6), vz: -(dir?.z || 0) * rnd(0.4, 1.8) + rnd(-0.8, 0.8), life: rnd(0.3, 0.7), s0: rnd(0.012, 0.03), s1: 0.012, a: 1, r: 0.05, g: 0.05, b: 0.05, grav: 9.8, drag: 0.4, kind: 2 }); }
  /** The air hissing out of a tyre stirs the dust under it. */
  hiss(x, y, z, side) { this.g.fx.smoke.emit({ x, y: y + 0.05, z, vx: side.x * rnd(0.4, 1.1), vy: rnd(0, 0.25), vz: side.z * rnd(0.4, 1.1), life: rnd(0.35, 0.8), s0: 0.05, s1: rnd(0.18, 0.32), a: 0.12, r: 0.62, g: 0.59, b: 0.54, drag: 2.6, rise: 0.05 }); }
  paint(c) { const m = (this.colours ??= new Map()), h = c.paint?.[0] || '#777777'; if (!m.has(h)) { const n = parseInt(h.slice(1), 16); m.set(h, [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((v) => v ** 2.2 * 0.8)); } return m.get(h); }
  /** A part of a car gives (cardamage.js say()). */
  broke(what, c, x, y, z) {
    if (this.dist(x, z) > NEAR || c.offView) return;
    if (what === 'lamp') { this.chips(x, y, z, 12, c.vx * 0.5, c.vz * 0.5, [0.8, 0.85, 0.85], 0.8); this.g.sound?.glassBreak?.(0.22 * clamp(1 - this.dist(x, z) / 50, 0, 1)); }
    else if (what === 'radiator') { this.play('Radiator_Burst', x, z, 0.45, {}, 1); for (let i = 0; i < 16; i++) this.steam(c, x, y, z, 1.6); }
    else if (what === 'torn') { this.sparks(x, y, z, 14, c.vx * 0.4, 1.2, c.vz * 0.4, 2.4); this.chips(x, y, z, 8, c.vx * 0.5, c.vz * 0.5, this.paint(c)); this.play('Crash_2_Bump', x, z, 0.4, { lp: 5200, rate: rnd(1.1, 1.35) }, 0.12); }
    else if (what === 'sprung') this.play('Crash_1_Tap', x, z, 0.5, { lp: 5000, rate: rnd(1.05, 1.25) }, 0.12);
    else if (what === 'clack') this.play('Crash_1_Tap', x, z, 0.16, { lp: 3400, rate: rnd(1.1, 1.35) }, 0.16);
    else if (what === 'wheel') { this.sparks(x, 0.2 + y - 0.3, z, 22, c.vx * 0.5, 1, c.vz * 0.5, 2.6); this.play('Crash_2_Bump', x, z, 0.5, { lp: 3000, rate: 0.85 }, 0.15); }
    else if (what === 'tyre') { const i = [0, 1, 2, 3].find((n) => c.flatTo[n] >= 1 && !(c._popped ??= {})[n]); if (i !== undefined) { c._popped[i] = 1; this.g.fx.tyrePop?.(c, i, null); this.g.sound?.tyrePop?.(clamp(0.9 - this.dist(x, z) / 90, 0, 0.9)); } }
  }
  steam(c, x, y, z, k = 1) { this.g.fx.smoke.emit({ x: x + rnd(-0.3, 0.3), y: y + rnd(0, 0.2), z: z + rnd(-0.2, 0.2), vx: c.vx * 0.5 + rnd(-0.5, 0.5) * k, vy: rnd(0.8, 1.8), vz: c.vz * 0.5 + rnd(-0.5, 0.5) * k, life: rnd(0.8, 1.7), s0: 0.14, s1: rnd(0.6, 1.2), a: 0.2, r: 0.88, g: 0.9, b: 0.92, drag: 1.2, rise: 0.8 }); }
  /** A loose panel, a wheel or a broken prop hits something at `v` m/s. */
  clatter(b, v) {
    if (this.dist(b.p.x, b.p.z) > 60) return; const { x, y, z } = b.p;
    if (b.kind === 'metal') { if (v > 2.5) this.sparks(x, y - b.h[1] * 0.5, z, Math.round(clamp(v, 0, 10)), b.v.x * 0.4, 0.6, b.v.z * 0.4, 1.4, 0.8); if (v > 1.4) this.play('Crash_1_Tap', x, z, clamp(v / 14, 0.05, 0.5) * clamp(b.mass / 16, 0.35, 1), { lp: 6500, rate: rnd(1.15, 1.5) * (b.mass < 5 ? 1.3 : 1) }, 0.09); }
    else if (b.kind === 'wheel') { if (v > 1.5) this.play('Pothole', x, z, clamp(v / 16, 0.05, 0.4), { lp: 2600 }, 0.15); }
    else if (b.kind === 'wood') { if (v > 1.5) this.play('Crash_1_Tap', x, z, clamp(v / 18, 0.05, 0.35), { lp: 1500, rate: rnd(0.75, 0.95) }, 0.1); }
  }
  /** After the cars have moved. */
  update(dt) {
    if (!(dt > 0)) return;
    for (const c of this.g.cars) {
      if (c.impact > 2.5 && c.impactAt) { this.impact(c, c.impact, c.impactAt); } c.impactAt = null;
      const s = c.scraping; if (s && s.power > 0) {
        if (this.dist(s.x, s.z) < 70) { const w = clamp(s.power / 60e3, 0, 1), n = (this.rest = (this.rest || 0) + w * 150 * dt) | 0; this.rest -= n; const y = surface.car(s.x, s.z) + (s.low ? 0.05 : rnd(0.35, 0.85)); s.low = false; if (n) this.sparks(s.x, y, s.z, n, s.vx * -0.25, 0.4, s.vz * -0.25, 1.6, 0.9); if (!s.metal && Math.random() < w * dt * 22) this.dust(s.x, y, s.z, 1, -s.vx * 0.1, -s.vz * 0.1, [0.6, 0.55, 0.48], 0.6, 0.22); }
        s.power = 0;
      }
      if (c.airLoss && !c.offView && Math.abs(c.vF) < 9) for (let i = 0; i < c.airLoss.length; i++) if (c.airLoss[i] > 0 && Math.random() < dt * 9 && this.dist(c.x, c.z) < 30) { c.wheelAt(i, HISS); const X = HISS.x - c.x, Z = HISS.z - c.z, cs = Math.cos(c.heading), sn = Math.sin(c.heading), s = Math.sign(X * cs - Z * sn) || 1; this.hiss(HISS.x + cs * s * 0.12, surface.car(c.x, c.z), HISS.z - sn * s * 0.12, { x: cs * s, z: -sn * s }); }
      const d = c.damage; if (!d || c.offView) continue; const v = c.speed, sn = Math.sin(c.heading), cs = Math.cos(c.heading);
      if (c.leak > 0 && !c.cold) { c.leak = Math.max(0, c.leak - dt / 75); if (Math.random() < dt * 26 * c.leak) { const x = rnd(-0.35, 0.35), z = c.spec.len / 2 - 0.45 - c.frame.faces[0].mean() * 0.8; this.steam(c, c.x + x * cs + z * sn, surface.car(c.x, c.z) + 0.85, c.z - x * sn + z * cs); } if (c.driver && c.health > 30) c.health = Math.max(30, c.health - dt * 0.35 * c.leak); }   // (it runs hot without its water, and weakens)
      for (const [n, l] of d.loose) if (v > 3 && (n.startsWith('bumper') || n === 'exhaust') && Math.random() < dt * Math.min(60, v * 5)) { const x = -(l.mid[0] || 0) - Math.sign(l.def.hang.at[0] || 0) * 0.75, z = l.mid[2] - (n === 'exhaust' ? 0.4 : 0); this.sparks(c.x + x * cs + z * sn, surface.car(c.x, c.z) + 0.06, c.z - x * sn + z * cs, 1, c.vx * 0.5, 0.8, c.vz * 0.5, 1); }
      for (let i = 0; i < 4; i++) if (c.lost[i] && v > 1 && Math.random() < dt * Math.min(120, v * 14)) { const x = (i % 2 ? -1 : 1) * 0.8, z = (i < 2 ? 1 : -1) * c.spec.wheelbase / 2; this.sparks(c.x + x * cs + z * sn, surface.car(c.x, c.z) + 0.08, c.z - x * sn + z * cs, 2, c.vx * 0.45, 0.8, c.vz * 0.45, 1.3); }
    }
  }
}
