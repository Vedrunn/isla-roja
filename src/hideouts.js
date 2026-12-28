// Safe places. Get inside a green REFUGIO without being seen and the police lose track of you: the search winds down fast (wanted.js SEARCH.hideRate).
// It is no use while they have you in sight: they saw where you went.
import * as THREE from 'three';
import { dist } from './util.js';
import { ground } from './ground.js';
import { showIf } from './viewcull.js';

const RADIUS = 9;
const AFTER_SHOT = 4;  // seconds after firing before a hideout works again

export const HIDEOUTS = [
  { x: 146, z: -80, name: 'SAFEHOUSE' },
  { x: -212, z: 11, name: 'VEDADO PARK' },
  { x: -17, z: 24, name: 'CENTRO PARK' },
  { x: -1045, z: 300, name: 'TOBACCO BARN', barn: true },
  { x: -420, z: 660, name: 'SUGAR FARM', barn: true },
];

function sign() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#2f6b3a'; g.fillRect(0, 0, 256, 80); g.strokeStyle = '#efe3c6'; g.lineWidth = 6; g.strokeRect(6, 6, 244, 68);
  g.fillStyle = '#efe3c6'; g.font = '700 40px Oswald, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('REFUGIO', 128, 43);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Hideouts {
  constructor(g) {
    this.g = g; this.current = null; this.was = false; this.t = 0;
    const glow = new THREE.MeshBasicMaterial({ color: '#59d36b', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    const edge = new THREE.MeshBasicMaterial({ color: '#59d36b', transparent: true, opacity: 0.75, depthWrite: false });
    this.glow = glow; this.walls = [];
    const label = new THREE.SpriteMaterial({ map: sign() });
    const wood = new THREE.MeshStandardMaterial({ color: '#7a4a28', roughness: 0.9 }), tin = new THREE.MeshStandardMaterial({ color: '#8f3b2e', roughness: 0.7 });
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.scene.add(m); return m; };
    for (const h of HIDEOUTS) {
      const y = ground.y(h.x, h.z); // (on the island's hills)
      add(new THREE.RingGeometry(RADIUS - 0.7, RADIUS, 48).rotateX(-Math.PI / 2), edge, h.x, y + 0.32, h.z);
      const wall = add(new THREE.CylinderGeometry(RADIUS, RADIUS, 2.4, 48, 1, true), glow, h.x, y + 1.2, h.z);
      if (h.park) this.walls.push(wall);   // (a park's: only while he is wanted, not to stand in the way of the park)
      const s = new THREE.Sprite(label); s.scale.set(6.4, 2, 1); s.position.set(h.x, y + (h.up || (h.barn ? 10.5 : 7.5)), h.z); g.scene.add(s);
      if (h.barn) {
        for (const [dx, dz] of [[-6, -5], [6, -5], [-6, 5], [6, 5]]) {
          add(new THREE.BoxGeometry(0.5, 5, 0.5), wood, h.x + dx, 2.5, h.z + dz).castShadow = true;
          g.grid.add({ x0: h.x + dx - 0.25, z0: h.z + dz - 0.25, x1: h.x + dx + 0.25, z1: h.z + dz + 0.25, h: 5, small: true });
        }
        add(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(10, 2.8, 8.6), tin, h.x, 6.4, h.z).castShadow = true;
      }
    }
  }

  at(P) { return HIDEOUTS.find((h) => dist(P.x, P.z, h.x, h.z) < RADIUS) || null; }

  /** Before the police look: is the player out of their reach this frame? */
  check(P) {
    const h = this.at(P), W = this.g.wanted;
    this.near = h;
    this.current = h && this.g.combat.shotT > AFTER_SHOT && !W.contact ? h : null;   // (what they see him do in there gives it away too)
    return !!this.current;
  }

  /** What the player is told about it, and the glow. */
  show(dt) {
    this.t += dt;
    this.glow.opacity = 0.14 + Math.sin(this.t * 2.5) * 0.05;
    const g = this.g, wanted = g.wanted.level > 0;
    for (const w of this.walls) showIf(w, wanted);
    if (wanted && this.near && !this.current) g.hud.prompt('★', 'THEY CAN SEE YOU: LOSE THEM FIRST');
    if (!this.current) { this.was = false; return; }
    if (!this.was) { this.was = true; if (wanted) g.hud.toast('HIDDEN', 'Nobody saw you come in: the search is winding down'); }
    if (wanted) g.hud.prompt('★', 'HIDING · LIE LOW');
  }
}
