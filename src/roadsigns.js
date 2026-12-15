// Road signs: the red PARE (stop) octagon and the round speed-limit discs (red ring, black figure), each on a thin steel pole with a grey back.
// nmroads.js decides where they stand (on the right-hand pavement of the approach, at the stop line, facing the drivers who come up to it); this builds
// them: every pole is one merged mesh and every face another (one atlas texture holds the PARE sign, the speed figures and the grey back), cut into
// 160 m squares so that only the signs near the player are drawn (streaming.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { splitMesh } from './streaming.js';

export const SPEEDS = [30, 40, 50, 60];
const CELL = 128, COLS = 4, POLE_H = 2.45, FACE_Y = 2.12, STOP_R = 0.4, DISC_R = 0.34;
const cellOf = (kind) => (kind === 'stop' ? 0 : kind === 'back' ? 7 : 1 + Math.max(0, SPEEDS.indexOf(kind)));

let atlas = null;
function makeAtlas() {
  if (atlas) return atlas;
  const c = document.createElement('canvas'); c.width = c.height = CELL * COLS;
  const g = c.getContext('2d'), R = CELL / 2;
  const at = (n) => [(n % COLS) * CELL + R, Math.floor(n / COLS) * CELL + R];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // PARE: a red octagon with a white rim and the word in white
  { const [x, y] = at(0), ring = (r, col) => { g.fillStyle = col; g.beginPath(); for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + (k * Math.PI) / 4; g.lineTo(x + Math.cos(a) * r, y - Math.sin(a) * r); } g.closePath(); g.fill(); };
    ring(R, '#f2efe6'); ring(R * 0.9, '#b3121f');
    g.fillStyle = '#f7f4ea'; g.font = `700 ${Math.round(CELL * 0.33)}px Oswald, "Arial Narrow", Arial, sans-serif`; g.fillText('PARE', x, y + 2); }
  // the speed limits: a white disc, a red ring, the figure in black
  SPEEDS.forEach((v, i) => {
    const [x, y] = at(1 + i);
    g.fillStyle = '#c4161f'; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
    g.fillStyle = '#f7f4ea'; g.beginPath(); g.arc(x, y, R * 0.74, 0, 7); g.fill();
    g.fillStyle = '#16140f'; g.font = `700 ${Math.round(CELL * 0.46)}px Oswald, "Arial Narrow", Arial, sans-serif`; g.fillText(String(v), x, y + 3);
  });
  { const [x, y] = at(7); g.fillStyle = '#8b9096'; g.fillRect(x - R, y - R, CELL, CELL); }   // the back of every sign: grey steel
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return (atlas = t);
}

/** Builds the signs. `list`: [{ x, y, z, nx, nz, kind }] with y the ground at the foot, (nx, nz) the way the face looks (towards the drivers), kind 'stop' or a speed in km/h. */
export function buildSigns(list) {
  if (!list.length) return [];
  const poles = [], P = [], N = [], U = [], I = [];
  for (const s of list) {
    const pole = new THREE.CylinderGeometry(0.045, 0.05, POLE_H, 6, 1); pole.translate(s.x - s.nx * 0.06, s.y + POLE_H / 2, s.z - s.nz * 0.06); poles.push(pole);
    const stop = s.kind === 'stop', r = stop ? STOP_R : DISC_R, seg = stop ? 8 : 20, cy = s.y + FACE_Y, rx = s.nz, rz = -s.nx;   // (rx, rz: the face's right, seen by the driver)
    for (const back of [false, true]) {
      const cell = cellOf(back ? 'back' : s.kind), cu = (cell % COLS) / COLS, cv = 1 - (Math.floor(cell / COLS) + 1) / COLS, off = back ? -0.115 : -0.045, sg = back ? -1 : 1;
      const base = P.length / 3;
      P.push(s.x + s.nx * off, cy, s.z + s.nz * off); N.push(s.nx * sg, 0, s.nz * sg); U.push(cu + 0.5 / COLS, cv + 0.5 / COLS);
      for (let k = 0; k < seg; k++) {
        const a = (stop ? Math.PI / 8 : 0) + (k / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        P.push(s.x + s.nx * off + rx * ca * r * sg, cy + sa * r, s.z + s.nz * off + rz * ca * r * sg); N.push(s.nx * sg, 0, s.nz * sg);
        U.push(cu + (0.5 + 0.5 * ca) / COLS, cv + (0.5 + 0.5 * sa) / COLS);
      }
      for (let k = 0; k < seg; k++) I.push(base, base + 1 + k, base + 1 + ((k + 1) % seg));   // (the back is the mirror image, so the same winding faces the other way)
    }
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  fg.setIndex(I.length > 0 && P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1));
  const face = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: makeAtlas(), roughness: 0.42, metalness: 0.15 }));
  const pg = mergeGeometries(poles); poles.forEach((g) => g.dispose());
  const pole = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: '#7c8086', roughness: 0.5, metalness: 0.5 }));
  face.name = 'road signs'; pole.name = 'road sign poles';
  for (const m of [face, pole]) { m.castShadow = true; m.receiveShadow = false; }
  return [...splitMesh(pole, 160), ...splitMesh(face, 160)];
}
