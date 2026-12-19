// The dark under a shoe. The sun's shadow has to start a hand's breadth away from what throws it (its map is coarse: shadow.bias in main.js), so that alone left
// Calvin hovering. Here each shoe darkens the ground right under itself: hard where the sole is down, wider and fainter as it comes up.
import * as THREE from 'three';
import { B } from './rig.js';
import { ground } from './ground.js';
import { surface } from './fx.js';
import { HEEL, TOES } from './footlock.js';

const FEET = [[B.LeftFoot, B.LeftToeBase], [B.RightFoot, B.RightToeBase]], DARK = 0.62, HIGH = 0.2;
const _h = new THREE.Vector3(), _t = new THREE.Vector3(), _b = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
let geo = null, map = null;

function blot() {
  const n = 64, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (const [at, a] of [[0, 1], [0.35, 0.86], [0.6, 0.45], [0.82, 0.12], [1, 0]]) r.addColorStop(at, `rgba(0,0,0,${a})`);
  g.fillStyle = r; g.fillRect(0, 0, n, n); return new THREE.CanvasTexture(c);
}

export class FootShade {
  constructor(human) {
    geo ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); map ??= blot(); this.human = human;
    this.marks = FEET.map(() => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: '#0b0d14', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.matrixAutoUpdate = false; m.renderOrder = 1; m.visible = false; m.name = 'footshade'; return m;
    });
  }
  hide() { for (const m of this.marks) m.visible = false; }
  /** After his pose is on the bones. `w`: 0..1, how much he is on his feet at all. */
  update(w) {
    const { group, list } = this.human, scene = group.parent;
    if (!scene?.isScene || w < 0.02 || !group.visible) return this.hide();
    group.updateMatrixWorld(true);
    FEET.forEach(([f, toe], i) => {
      const m = this.marks[i]; if (m.parent !== scene) scene.add(m);
      _h.copy(HEEL).applyMatrix4(list[f].matrixWorld); _t.copy(TOES[1]).applyMatrix4(list[toe].matrixWorld); _b.copy(TOES[0]).applyMatrix4(list[toe].matrixWorld);
      const x = (_h.x + _t.x) / 2, z = (_h.z + _t.z) / 2, y = surface.y(x, z), up = Math.max(0, (_h.y + _t.y + _b.y) / 3 - y), near = Math.max(0, 1 - up / HIGH);
      m.visible = near > 0.02; if (!m.visible) return;
      m.material.opacity = DARK * near * near * w;
      // along the shoe, flat on the slope
      _z.set(_t.x - _h.x, 0, _t.z - _h.z); const len = Math.max(0.2, _z.length()); _z.normalize(); _y.set(-ground.gx(x, z), 1, -ground.gz(x, z)).normalize();
      _z.addScaledVector(_y, -_z.dot(_y)).normalize(); _x.crossVectors(_y, _z);
      const wide = 0.24 + up * 0.8, long = len + 0.15 + up * 0.8;
      m.matrix.copy(_m.makeBasis(_x.multiplyScalar(wide), _y, _z.multiplyScalar(long)).setPosition(x, y + 0.012, z)); m.matrixWorldNeedsUpdate = true;
    });
  }
}
