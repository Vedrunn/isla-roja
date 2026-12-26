// The lamps a driver talks to the others with: indicators (driver.js sets car.signal: -1 left, 1 right, 2 both, for a car that has broken down or stopped where it should not) and brake lights.
// All of them, on every car near the camera, are one set of points: one draw call.
import * as THREE from 'three';
import { ground } from '../ground.js';

const MOST = 320, FAR = 130;
const AMBER = [1, 0.5, 0.06], RED = [1, 0.07, 0.04];

export class Signals {
  constructor(scene) {
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.9)'); r.addColorStop(0.55, 'rgba(255,255,255,0.28)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32);
    const geo = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(MOST * 3), 3); this.col = new THREE.BufferAttribute(new Float32Array(MOST * 3), 3);
    geo.setAttribute('position', this.pos.setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', this.col.setUsage(THREE.DynamicDrawUsage)); geo.setDrawRange(0, 0);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.34, map: new THREE.CanvasTexture(c), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
    this.points.frustumCulled = false; this.points.visible = false; scene.add(this.points); this.t = 0;
  }
  update(dt, cars, px, pz) {
    this.t += dt; let n = 0; const P = this.pos.array, C = this.col.array;
    const put = (x, y, z, c) => { if (n >= MOST) return; P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z; C[n * 3] = c[0]; C[n * 3 + 1] = c[1]; C[n * 3 + 2] = c[2]; n++; };
    for (const c of cars) {
      if (!c.driver || c.health <= 0 || c.offView || Math.abs(c.x - px) > FAR || Math.abs(c.z - pz) > FAR) continue;
      const player = c.driver === 'player', sig = player ? 0 : c.signal, on = sig && (this.t * 1.45 + (c.driver.id ?? 0) * 0.37) % 1 < 0.55, stop = (c.gear === -1 ? c.throttle : c.brake) > 0.04; if (!on && !stop) continue;
      const s = c.spec, fx = Math.sin(c.heading), fz = Math.cos(c.heading), rx = -fz, rz = fx, y = ground.y(c.x, c.z) + (s.bike ? 0.78 : s.lampY ?? 0.76), l = s.len / 2, w = s.bike ? 0.16 : s.wid * 0.36;
      if (stop) for (const e of s.bike ? [0] : [-1, 1]) put(c.x - fx * l + rx * w * 0.86 * e, y + 0.05, c.z - fz * l + rz * w * 0.86 * e, RED);
      if (on) for (const e of [-1, 1]) if (sig === 2 || sig === e) { put(c.x + fx * l + rx * w * e, y - 0.08, c.z + fz * l + rz * w * e, AMBER); put(c.x - fx * (l + 0.02) + rx * w * 1.1 * e, y - 0.04, c.z - fz * (l + 0.02) + rz * w * 1.1 * e, AMBER); }
    }
    this.points.visible = n > 0; this.points.geometry.setDrawRange(0, n); if (n) { this.pos.needsUpdate = this.col.needsUpdate = true; }
  }
}
