// The Banco Nacional's vault door, built here: a round door of turned steel on a crane hinge, its bolts round the rim, the hand wheel, the
// combination dial, the time lock behind its glass, and the steel surround in the wall with the strikes the bolts go into.
// Everything is in the door's own frame: x along the door from the hinge, y up from the floor, z out towards the hall (its face).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BANK } from './bankmodels.js';

/** The door's middle and its radius, and the opening behind it. */
export const DOOR = { x: 0.98, y: 1.05, R: 0.93, HOLE: 0.9, FACE: 0.225 };
const BOLTS = [-78, -55, -31, -8, 16, 40, 64, 90, 116, -104];   // round the rim (degrees from the free edge; none where the hinge is)
const BOLT_OUT = 0.975, BOLT_IN = 0.845;
const rad = (d) => (d * Math.PI) / 180;
const clamp = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => { const u = clamp(v); return u * u * (3 - 2 * u); };

// ---------------------------------------------------------------- what the steel looks like
/** Streaks as a lathe or a grinding wheel leaves them (they run along u: round a turned part). */
function brushed() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#b0b0b0'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 2600; i++) {
    const v = 120 + Math.random() * 135;
    g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},${0.1 + Math.random() * 0.35})`;
    g.fillRect(Math.random() * 256 - 64, Math.random() * 512, 40 + Math.random() * 216, Math.random() < 0.9 ? 1 : 2);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
/** What the steel has to mirror: a dim hall with its lamps and a bright way out. */
function hallLight(renderer) {
  const scene = new THREE.Scene();
  const flat = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(12, 6, 12), flat(0x4a4034)));
  const put = (w, h, mat, x, y, z, rx = 0, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); scene.add(m); };
  put(12, 12, flat(0x8d8272), 0, -2.9, 0, -Math.PI / 2);
  for (const x of [-3, 0, 3]) for (const z of [-2, 2.5]) put(1.1, 1.1, flat(0xfff0cf, 7), x, 2.9, z, Math.PI / 2);
  put(3.5, 3, flat(0xdfe8f2, 2.4), 0, -0.4, 5.9);
  put(1.4, 3.2, flat(0xfff6e4, 1.6), -5.9, 0, 1, 0, Math.PI / 2);
  put(1, 2.4, flat(0xffd9a0, 2), 5.9, 0, -1.5, 0, -Math.PI / 2);
  const pmrem = new THREE.PMREMGenerator(renderer), map = pmrem.fromScene(scene, 0.035).texture;
  pmrem.dispose();
  return map;
}
function steels(renderer) {
  const env = hallLight(renderer), streaks = brushed();
  const m = (color, roughness, metalness = 0.92, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, envMap: env, envMapIntensity: 1.05, roughnessMap: streaks, bumpMap: streaks, bumpScale: 0.35, ...o });
  return {
    env,
    steel: m(0x9ca1a6, 0.5), polished: m(0xc9ccd0, 0.26), dark: m(0x6b7177, 0.55, 0.85), frame: m(0x71767a, 0.66, 0.75),
    chrome: m(0xe6e8ea, 0.16, 1, { bumpScale: 0.05 }), brass: m(0xb9924c, 0.36, 1), black: m(0x15161a, 0.55, 0.4),
    glass: new THREE.MeshStandardMaterial({ color: 0xbfd4d8, roughness: 0.04, metalness: 0.3, envMap: env, envMapIntensity: 1.4, transparent: true, opacity: 0.22, depthWrite: false }),
  };
}

// ---------------------------------------------------------------- the shapes
/** A turned part about the door's axis (+z): `profile` is [r, z] from the back's middle round to the front's middle. Each step keeps its own edge. */
function turned(profile, segments = 72) {
  const parts = [];
  for (let i = 1; i < profile.length; i++) parts.push(new THREE.LatheGeometry([new THREE.Vector2(...profile[i - 1]), new THREE.Vector2(...profile[i])], segments));
  const g = mergeGeometries(parts); parts.forEach((p) => p.dispose());
  return g.rotateX(Math.PI / 2);
}
/** A plain round bar of radius r from z0 to z1, its ends chamfered. */
const stud = (r, z0, z1, segments = 24) => { const c = Math.min(r * 0.25, (z1 - z0) * 0.25); return turned([[0, z0], [r, z0], [r, z1 - c], [r - c, z1], [0, z1]], segments); };
/** A flat piece cut from plate, `depth` thick from z, its edges broken. */
function plate(shape, z, depth, bevel = 0.008) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 40 });
  return g.translate(0, 0, z + bevel);
}
const box = (x0, x1, y0, y1) => { const s = new THREE.Shape(); s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.closePath(); return s; };
/** A shallow dome: a rivet or a screw's head, standing on the plane z. */
const rivet = (r, x, y, z) => new THREE.SphereGeometry(r, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.6).translate(x, y, z);

/** Gathers geometries by material and hangs one mesh for each from `parent`. */
function maker(parent) {
  const by = new Map();
  return {
    add(mat, geo, x = 0, y = 0, z = 0) { if (x || y || z) geo.translate(x, y, z); if (!by.has(mat)) by.set(mat, []); by.get(mat).push(geo.index ? geo.toNonIndexed() : geo); return geo; },
    done() {
      for (const [mat, list] of by) {
        const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.receiveShadow = true; mesh.name = 'vault'; parent.add(mesh);
        list.forEach((g) => g.dispose());
      }
      by.clear();
    },
  };
}

function lettering(lines, w, h, paint, ink, ring = false) {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d');
  g.fillStyle = paint; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = ink; g.lineWidth = 6; if (!ring) g.strokeRect(12, 12, c.width - 24, c.height - 24);
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach(([text, size], i) => { g.font = `bold ${size}px Georgia, "Times New Roman", serif`; g.fillText(text, c.width / 2, (c.height * (i + 0.5)) / lines.length + 3, c.width - 48); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** The dial's face: a hundred marks and every tenth numbered. */
function dialFace() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#e8e6de'; g.fillRect(0, 0, 512, 512);
  g.translate(256, 256); g.strokeStyle = '#111'; g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 44px Arial, sans-serif';
  for (let i = 0; i < 100; i++) {
    g.save(); g.rotate((i / 100) * Math.PI * 2);
    g.lineWidth = i % 5 === 0 ? 7 : 3;
    g.beginPath(); g.moveTo(0, -246); g.lineTo(0, i % 10 === 0 ? -205 : i % 5 === 0 ? -214 : -226); g.stroke();
    if (i % 10 === 0) g.fillText(String(i), 0, -175);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- the door
function buildLeaf(S) {
  const leaf = new THREE.Group(); leaf.name = 'vault door';
  const M = maker(leaf), { x: cx, y: cy, R } = DOOR, at = (mat, g) => M.add(mat, g, cx, cy, 0);
  // the slab: a plug that goes into the opening, and the flange over the surround
  at(S.dark, turned([[0, -0.2], [0.80, -0.2], [0.85, -0.17], [0.85, -0.04], [0.885, -0.02], [0.885, 0.1]], 96));
  at(S.steel, turned([[0.885, 0.1], [R - 0.012, 0.1], [R, 0.112], [R, 0.188], [R - 0.022, 0.21], [0.875, 0.21]], 96));
  // the face, stepped in rings
  at(S.polished, turned([[0.875, 0.21], [0.862, 0.235], [0.80, 0.235], [0.788, 0.215]], 96));
  at(S.dark, turned([[0.788, 0.215], [0.70, 0.215]], 96));
  at(S.steel, turned([[0.70, 0.215], [0.688, 0.243], [0.632, 0.243], [0.62, DOOR.FACE]], 96));
  at(S.polished, turned([[0.62, DOOR.FACE], [0.0, DOOR.FACE]], 96));
  // the back: the boltwork behind a plate of glass
  at(S.steel, turned([[0, -0.203], [0.56, -0.203], [0.56, -0.2]], 64).rotateY(0));
  for (let i = 0; i < BOLTS.length; i++) {
    const a = rad(BOLTS[i]), bar = new THREE.BoxGeometry(0.5, 0.045, 0.018);
    bar.translate(0.55, 0, -0.213).rotateZ(a); at(S.chrome, bar);
    at(S.brass, stud(0.04, -0.225, -0.2, 16).translate(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0));
  }
  at(S.brass, stud(0.16, -0.235, -0.2, 40));
  at(S.glass, turned([[0.0, -0.245], [0.62, -0.245]], 64).rotateY(Math.PI));
  // rivets round the two flat rings, screws round the hub
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; M.add(S.chrome, rivet(0.014, cx + Math.cos(a) * 0.832, cy + Math.sin(a) * 0.832, 0.234)); }
  for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * Math.PI * 2; M.add(S.steel, rivet(0.02, cx + Math.cos(a) * 0.744, cy + Math.sin(a) * 0.744, 0.214)); }
  // the wheel's boss
  const [hx, hy] = BANK.HUB;
  M.add(S.dark, turned([[0.2, DOOR.FACE], [0.2, 0.252], [0.17, 0.262], [0.125, 0.262], [0.115, 0.28], [0, 0.28]], 56), hx, hy, 0);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; M.add(S.chrome, rivet(0.014, hx + Math.cos(a) * 0.17, hy + Math.sin(a) * 0.17, 0.261)); }
  // the time lock: three clocks behind a glazed porthole over the wheel
  const ty = hy + 0.57;
  M.add(S.brass, turned([[0.17, DOOR.FACE], [0.17, 0.262], [0.155, 0.272], [0.138, 0.262], [0.138, DOOR.FACE]], 48), hx, ty, 0);
  M.add(S.black, turned([[0.138, 0.23], [0, 0.23]], 40), hx, ty, 0);
  for (const [dx, dy] of [[-0.062, -0.03], [0.062, -0.03], [0, 0.062]]) {
    M.add(S.chrome, stud(0.048, 0.228, 0.24, 24), hx + dx, ty + dy, 0);
    M.add(S.black, new THREE.BoxGeometry(0.005, 0.032, 0.003).translate(0, 0.013, 0).rotateZ(dx * 17 + 0.4), hx + dx, ty + dy, 0.2425);
    M.add(S.black, new THREE.BoxGeometry(0.004, 0.022, 0.003).translate(0, 0.009, 0).rotateZ(dy * 31 - 1.7), hx + dx, ty + dy, 0.2425);
  }
  M.add(S.glass, turned([[0.138, 0.256], [0, 0.262]], 40), hx, ty, 0);
  // the grab bar at the free edge
  const gx = BANK.DOOR_W + 0.04 - 0.13;
  for (const y of [0.92, 1.56]) {
    M.add(S.brass, stud(0.046, DOOR.FACE, 0.245, 24), gx, y, 0);
    M.add(S.chrome, stud(0.022, 0.235, 0.38, 20), gx, y, 0);
  }
  M.add(S.chrome, new THREE.CapsuleGeometry(0.024, 0.68, 6, 20), gx, 1.24, 0.38);
  // the dial's bezel and the mark over it
  const [dx, dy] = BANK.DIAL;
  M.add(S.brass, turned([[0.158, DOOR.FACE], [0.158, 0.252], [0.142, 0.262], [0.126, 0.252], [0, 0.252]], 56), dx, dy, 0);
  M.add(S.brass, new THREE.BoxGeometry(0.012, 0.04, 0.014), dx, dy + 0.146, 0.276);
  // the maker's plate, screwed on under the wheel
  const py = cy - 0.575;
  M.add(S.brass, plate(box(-0.3, 0.3, -0.085, 0.085), DOOR.FACE, 0.02), cx, py, 0);
  for (const [ex, ey] of [[-0.275, -0.062], [0.275, -0.062], [-0.275, 0.062], [0.275, 0.062]]) M.add(S.chrome, rivet(0.011, cx + ex, py + ey, DOOR.FACE + 0.019));
  const words = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.125), new THREE.MeshStandardMaterial({ map: lettering([['BANCO NACIONAL DE CUBA', 42], ['LA HABANA · 1952', 30]], 0.5, 0.125, '#b08d4a', '#241a08'), roughness: 0.34, metalness: 0.75, envMap: S.env }));
  words.position.set(cx, py, DOOR.FACE + 0.0215); leaf.add(words);
  // the crane hinge's two arms, out across the face to the door's shoulders
  for (const [y, reach] of [[1.66, 0.6], [0.46, 0.66]]) {
    const s = new THREE.Shape();
    s.moveTo(-0.03, -0.085); s.lineTo(reach, -0.048); s.absarc(reach, 0, 0.048, -Math.PI / 2, Math.PI / 2, false); s.lineTo(-0.03, 0.085); s.closePath();
    M.add(S.dark, plate(s, 0.262, 0.055, 0.012), 0, y, 0);
    M.add(S.steel, stud(0.062, DOOR.FACE, 0.33, 28), reach, y, 0);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; M.add(S.chrome, rivet(0.008, reach + Math.cos(a) * 0.04, y + Math.sin(a) * 0.04, 0.33)); }
    M.add(S.dark, new THREE.CylinderGeometry(0.062, 0.062, 0.17, 24), 0, y, 0.02);      // the knuckle that goes round on the post
    M.add(S.dark, plate(box(-0.045, 0.045, -0.085, 0.085), 0.02, 0.29, 0.01), 0, y, 0);
    M.add(S.chrome, new THREE.SphereGeometry(0.035, 16, 8), 0, y + 0.085, 0.02);
  }
  M.done();
  return leaf;
}

/** The hand wheel, about its own axis (its rim 0.4 m out, at the height off the face that his hands take it). */
function buildWheel(S) {
  const wheel = new THREE.Group(); wheel.name = 'vault wheel';
  const M = maker(wheel), Z = 0.41;
  M.add(S.chrome, new THREE.TorusGeometry(0.4, 0.024, 16, 96), 0, 0, Z);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const spoke = new THREE.CylinderGeometry(0.015, 0.025, 0.46, 16).translate(0, 0.27, 0).rotateZ(a);
    M.add(S.chrome, spoke, 0, 0, Z);
    M.add(S.brass, new THREE.SphereGeometry(0.036, 20, 14), -Math.sin(a) * 0.515, Math.cos(a) * 0.515, Z);
  }
  M.add(S.steel, turned([[0.105, 0.28], [0.105, 0.30], [0.075, 0.315], [0.06, 0.38], [0.082, 0.39], [0.082, 0.43], [0.06, 0.445], [0, 0.445]], 48));
  M.add(S.brass, turned([[0.045, 0.445], [0.038, 0.465], [0.018, 0.478], [0, 0.48]], 32));
  M.done();
  return wheel;
}

/** The combination dial: the numbered face and its knurled knob. */
function buildDial(S) {
  const dial = new THREE.Group(); dial.name = 'vault dial';
  const M = maker(dial);
  M.add(S.chrome, turned([[0.122, 0.252], [0.122, 0.278], [0.114, 0.286]], 64));
  M.add(S.steel, turned([[0.054, 0.29], [0.054, 0.296], [0.045, 0.302]], 40));
  M.add(S.brass, turned([[0.042, 0.29], [0.042, 0.346], [0.034, 0.356], [0, 0.356]], 20));
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; M.add(S.chrome, new THREE.CylinderGeometry(0.0045, 0.0045, 0.042, 6).rotateX(Math.PI / 2), Math.cos(a) * 0.043, Math.sin(a) * 0.043, 0.326); }
  M.done();
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.115, 64), new THREE.MeshStandardMaterial({ map: dialFace(), roughness: 0.3, metalness: 0.15, envMap: S.env }));
  face.position.z = 0.2865; dial.add(face);
  return dial;
}

/** The bolts in the door's rim: setBolts(0) out into their strikes, (1) drawn into the door, one after another. */
function buildBolts(S) {
  const group = new THREE.Group(); group.name = 'vault bolts';
  const body = new THREE.CylinderGeometry(0.036, 0.036, 0.15, 20), end = new THREE.CylinderGeometry(0.024, 0.036, 0.02, 20).translate(0, 0.085, 0);
  const shape = mergeGeometries([body.toNonIndexed(), end.toNonIndexed()]);
  const bolts = BOLTS.map((deg) => {
    const m = new THREE.Mesh(shape, S.chrome); m.receiveShadow = true; m.rotation.z = rad(deg) - Math.PI / 2; group.add(m);
    return m;
  });
  group.set = (k) => bolts.forEach((m, i) => {
    const a = rad(BOLTS[i]), r = BOLT_OUT + (BOLT_IN - BOLT_OUT) * smooth((k - (i / BOLTS.length) * 0.62) / 0.38);
    m.position.set(DOOR.x + Math.cos(a) * r, DOOR.y + Math.sin(a) * r, 0.155);
  });
  group.set(0);
  return group;
}

/** The surround in the wall (it does not move): the steel about the opening, its stepped collar, the strikes and the hinge's post. */
function buildFrame(S) {
  const frame = new THREE.Group(); frame.name = 'vault surround';
  const M = maker(frame), { x: cx, y: cy, HOLE } = DOOR;
  // the opening: round, with a flat step at its foot wide enough to walk through
  const outline = box(-0.24, 2.04, 0, 2.8), half = 0.45, foot = cy - Math.sqrt(HOLE * HOLE - half * half), a0 = Math.atan2(foot - cy, half);
  const hole = new THREE.Path();
  hole.moveTo(cx - half, 0.03); hole.lineTo(cx + half, 0.03); hole.lineTo(cx + half, foot);
  hole.absarc(cx, cy, HOLE, a0, Math.PI - a0, false);
  hole.lineTo(cx - half, 0.03);
  outline.holes.push(hole);
  M.add(S.frame, plate(outline, -0.25, 0.34, 0.012));
  // the collar about it, in two steps
  M.add(S.dark, turned([[1.04, 0.09], [1.04, 0.108], [1.015, 0.122], [0.97, 0.122], [0.955, 0.1], [HOLE + 0.004, 0.1], [HOLE, 0.085]], 96), cx, cy, 0);
  // the mouldings round the whole surround, and its screws
  for (const [x0, x1, y0, y1] of [[-0.24, -0.17, 0, 2.8], [1.97, 2.04, 0, 2.8], [-0.17, 1.97, 2.72, 2.8]]) M.add(S.dark, plate(box(x0, x1, y0, y1), 0.085, 0.035, 0.01));
  for (const y of [0.18, 0.75, 1.35, 1.95, 2.55]) for (const x of [-0.205, 2.005]) M.add(S.steel, rivet(0.018, x, y, 0.12));
  for (const x of [0.25, 0.75, 1.25, 1.75]) M.add(S.steel, rivet(0.018, x, 2.76, 0.12));
  // the strikes the bolts shoot into
  for (const deg of BOLTS) {
    const a = rad(deg), x = Math.cos(a), y = Math.sin(a), put = (w, h, d, along, across, z) => M.add(S.steel, new THREE.BoxGeometry(w, h, d).rotateZ(a), cx + x * along - y * across, cy + y * along + x * across, z);
    put(0.085, 0.024, 0.085, 1.03, 0.053, 0.13); put(0.085, 0.024, 0.085, 1.03, -0.053, 0.13); put(0.028, 0.13, 0.085, 1.072, 0, 0.13);
  }
  // the hinge's post, its brackets into the wall
  M.add(S.steel, new THREE.CylinderGeometry(0.036, 0.036, 2.0, 24), 0, 1.06, 0.02);
  for (const y of [0.3, 1.1, 1.87]) {
    M.add(S.dark, plate(box(-0.2, 0.02, -0.065, 0.065), 0.0, 0.11, 0.012), 0, y, -0.02);
    M.add(S.dark, new THREE.CylinderGeometry(0.07, 0.07, 0.11, 24), 0, y, 0.02);
    for (const x of [-0.16, -0.1]) M.add(S.chrome, rivet(0.013, x, y, 0.09));
  }
  M.add(S.brass, new THREE.SphereGeometry(0.048, 18, 12), 0, 2.08, 0.02);
  M.done();
  return frame;
}

export function buildVault(renderer) {
  const S = steels(renderer);
  const leaf = buildLeaf(S), wheel = buildWheel(S), dial = buildDial(S), bolts = buildBolts(S), frame = buildFrame(S);
  wheel.position.set(BANK.HUB[0], BANK.HUB[1], 0); dial.position.set(BANK.DIAL[0], BANK.DIAL[1], 0);
  leaf.add(wheel, dial, bolts);
  return { leaf, wheel, dial, bolts, frame };
}
