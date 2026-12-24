// 3D models of the seven weapons. They are used twice: drawn once into pictures for the HUD, the weapon wheel and the gun shop
// (renderGunImages), and held in the hands of Calvin and the officers (weaponrig.js animates the moving parts).
// Each gun is drawn in centimetres with the muzzle pointing to +x, up is +y and the side we see is +z (the shooter's right).
// The pistol (a Beretta M70), the Mauser C96, the AK-47, the Tommy gun, the shotgun (a Remington 31) and the sniper rifle (a scoped Kar98k) are scanned-quality models with 2K PBR textures (assets/guns, loaded by loadGunAssets before the game starts); the others are built
// from shapes: silhouettes (receivers, stocks, grips) are extruded outlines with a small bevel; barrels, drums and scopes are cylinders.
// Every gun comes back as a group whose userData holds:
//   parts    the pieces that move (slide, hammer, trigger, mag, cylinder, bolt, pump ...), each a group with its pivot at the origin of the part
//   anchors  named points on the gun (the muzzle, where the empty cases come out, where the other hand takes hold ...); they ride along with the part they are on
//   grip     [x, y] of the middle of the shooting hand's grip, in cm
import * as THREE from 'three';
import { gunMaterials, stampPlate, setGunScan } from './guntex.js';
import { buildFist } from './fist.js';
import { loadMesh } from './meshbin.js';

// ---------------------------------------------------------------------------------------------------------------- the AK-47 model
// assets/guns/ak47.bin (IRM1, see meshbin.js) holds the rifle already in the gun frame (cm, bore on y = 0, the rear of the receiver near x = 0)
// in four groups: 0 the body, 1 the magazine, 2 the bolt carrier with its charging handle, 3 the trigger. One 2048 texture set covers it all:
// colour, a tangent-space normal map, and roughness (green) with metalness (blue). Converted from the FBX the user sent (2480 triangles).
let AK = null, TOM = null, BER = null, MAU = null, REM = null, KAR = null, MACH = null;   // (MAU: the Mauser C96, assets/guns/mauser.bin: tools/mauser. BER: the Beretta M70, assets/guns/beretta.bin: tools/beretta. REM: the Remington 31, assets/guns/remington.bin: tools/remington. KAR: the Kar98k, assets/guns/kar98k.bin: tools/kar98k. MACH: the machete, assets/guns/machete.bin, made and baked in Blender: tools/machete)
/** Fetch the scanned-quality guns (the pistol, the Mauser, the AK-47, the Tommy gun, the Remington 31 and the Kar98k): their meshes and textures (once). If one fails to load, the one built from shapes stands in, so the game still starts. */
export function loadGunAssets() {
  const set = (name) => Promise.all(['diff', 'nor', 'arm'].map((k) => new THREE.ImageLoader().loadAsync(`assets/guns/${name}_${k}.jpg`))).then(([diff, nor, arm]) => ({ diff, nor, arm }));
  return (loadGunAssets.p ??= Promise.all([
    Promise.all([loadMesh('assets/guns/ak47.bin'), set('ak47')]).then(([mesh, tex]) => { AK = mesh.parts; setGunScan('ak47', tex); })
      .catch((e) => console.warn('AK-47 model not loaded, the built one stands in:', e)),
    Promise.all([loadMesh('assets/guns/tommy.bin'), set('tommy'), set('tdrum')]).then(([mesh, body, drum]) => { TOM = mesh.parts; setGunScan('tommy', body); setGunScan('tdrum', drum); })
      .catch((e) => console.warn('Tommy gun model not loaded, the built one stands in:', e)),
    Promise.all([loadMesh('assets/guns/beretta.bin'), set('beretta'), set('berettamag')]).then(([mesh, body, mag]) => { BER = mesh.parts; setGunScan('beretta', body); setGunScan('berettamag', mag); })
      .catch((e) => console.warn('Beretta model not loaded, the built pistol stands in:', e)),
    Promise.all([loadMesh('assets/guns/mauser.bin'), set('mauser')]).then(([mesh, tex]) => { MAU = mesh.parts; setGunScan('mauser', tex); })
      .catch((e) => console.warn('Mauser model not loaded, the built revolver stands in:', e)),
    Promise.all([loadMesh('assets/guns/remington.bin'), set('remington')]).then(([mesh, tex]) => { REM = mesh.parts; setGunScan('remington', tex); })
      .catch((e) => console.warn('Remington model not loaded, the built shotgun stands in:', e)),
    Promise.all([loadMesh('assets/guns/kar98k.bin'), set('kar98k')]).then(([mesh, tex]) => { KAR = mesh.parts; setGunScan('kar98k', tex); })
      .catch((e) => console.warn('Kar98k model not loaded, the built sniper rifle stands in:', e)),
    Promise.all([loadMesh('assets/guns/machete.bin'), set('machete')]).then(([mesh, tex]) => { MACH = mesh.parts; setGunScan('machete', tex); })
      .catch((e) => console.warn('machete model not loaded, the built one stands in:', e)),
  ]));
}

// ---------------------------------------------------------------------------------------------------------------- shape helpers
const V2 = (p) => new THREE.Vector2(p[0], p[1]);
const mesh = (geo, mat) => new THREE.Mesh(geo, mat);

/** An outline (list of [x, y]) pushed out along z: centred on z with the total thickness `depth`. */
function ext(pts, depth, mat, { z = 0, bevel = 0.12, holes = [] } = {}) {
  const s = new THREE.Shape(pts.map(V2));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(V2)));
  const d = Math.max(0.02, depth - bevel * 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 14 });
  g.translate(0, 0, z - d / 2);
  return mesh(g, mat);
}
/** A rectangle with rounded corners, as an outline. */
function rr(x0, y0, x1, y1, r = 0.3, n = 4) {
  const out = [], c = [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180], [x1 - r, y0 + r, 270]];
  for (const [cx, cy, a0] of c) for (let i = 0; i <= n; i++) { const a = ((a0 + (90 * i) / n) * Math.PI) / 180; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}
const box = (x0, y0, x1, y1, depth, mat, o = {}) => ext(rr(x0, y0, x1, y1, o.r ?? Math.min(0.25, (x1 - x0) / 3, (y1 - y0) / 3)), depth, mat, o);
/** A smooth curve through points, as a list of points. */
function spline(pts, n = 24) { return new THREE.SplineCurve(pts.map(V2)).getPoints(n).map((p) => [p.x, p.y]); }
/** A band of width `w` along a path (for curved magazines, trigger guards, triggers). */
function strip(path, w, depth, mat, o = {}) {
  const p = o.smooth === false ? path : spline(path, o.n ?? 28), L = [], R = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    const t = i / (p.length - 1), ww = Array.isArray(w) ? w[0] + (w[1] - w[0]) * t : w;
    L.push([p[i][0] - (ty / l) * ww / 2, p[i][1] + (tx / l) * ww / 2]); R.push([p[i][0] + (ty / l) * ww / 2, p[i][1] - (tx / l) * ww / 2]);
  }
  return ext([...L, ...R.reverse()], depth, mat, { bevel: o.bevel ?? 0.08, z: o.z ?? 0 });
}
/** Small pieces set along a path, turned to follow it (ribs on a magazine, fins). */
function along(path, ts, w, h, depth, mat, z, group, n = 40) {
  const p = spline(path, n);
  for (const t of ts) {
    const i = Math.min(p.length - 2, Math.floor(t * (p.length - 1))), a = p[i], b = p[i + 1], m = mesh(new THREE.BoxGeometry(w, h, depth), mat);
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z); m.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2; group.add(m);
  }
}
/** A cylinder lying along x (radius r1 at the x0 end, r2 at the x1 end). */
function cylX(x0, x1, r1, y, z, mat, r2 = r1, seg = 32) {
  const g = new THREE.CylinderGeometry(r2, r1, x1 - x0, seg, 1); g.rotateZ(-Math.PI / 2); g.translate((x0 + x1) / 2, y, z); return mesh(g, mat);
}
/** A disc with its axis along z (a revolver cylinder, a drum). */
function cylZ(x, y, r, z0, z1, mat, seg = 48) {
  const g = new THREE.CylinderGeometry(r, r, z1 - z0, seg, 1); g.rotateX(Math.PI / 2); g.translate(x, y, (z0 + z1) / 2); return mesh(g, mat);
}
/** A cylinder standing along y. */
function cylY(x, y0, y1, r, z, mat, seg = 24) { const g = new THREE.CylinderGeometry(r, r, y1 - y0, seg); g.translate(x, (y0 + y1) / 2, z); return mesh(g, mat); }
const ball = (x, y, z, r, mat) => { const m = mesh(new THREE.SphereGeometry(r, 20, 14), mat); m.position.set(x, y, z); return m; };
const ring = (x, y, R, r, z, mat) => { const m = mesh(new THREE.TorusGeometry(R, r, 10, 40), mat); m.position.set(x, y, z); return m; };
function both(g, make, z) { const a = make(z), b = make(-z); g.add(a, b); return [a, b]; } // the same piece on both sides
/** A flat plate of stamped lettering on a side of the gun (side +1 is the shooter's right, -1 the left). */
function stamp(g, lines, w, h, x, y, z, side = 1, o) { const m = stampPlate(lines, w, h, o); m.position.set(x, y, z * side); if (side < 0) m.rotation.y = Math.PI; g.add(m); return m; }

// ---------------------------------------------------------------------------------------------------------------- parts and anchors
const root = () => { const g = new THREE.Group(); g.userData = { parts: {}, anchors: {}, grip: [0, 0] }; return g; };
/** A moving piece: returns the group to add its meshes to (in the gun's own coordinates). `pivot` is where it turns. */
function part(R, parent, name, pivot = [0, 0, 0]) {
  const outer = new THREE.Group(), inner = new THREE.Group();
  outer.position.set(...pivot); inner.position.set(-pivot[0], -pivot[1], -pivot[2]);
  outer.add(inner); parent.add(outer); outer.userData.isPart = true; outer.userData.rest = outer.position.clone();
  R.userData.parts[name] = outer; return inner;
}
/** A named point (the muzzle, a hand hold ...) on `parent`, in the gun's coordinates. */
function anchor(R, parent, name, x, y, z = 0) {
  const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); R.userData.anchors[name] = o; return o;
}

// ---------------------------------------------------------------------------------------------------------------- the weapons
function pistol(M) { return BER && M.beretta && M.berettamag ? pistolModel(M) : pistolBuilt(M); }

/**
 * The Beretta M70 from assets/guns ("Beretta M70" by Wallenstain, CC BY 4.0, refinished in Blender with worn bluing and walnut grips: tools/beretta).
 * It is already in the gun frame (cm, bore on y = 0, the rear of the slide at x = 0, muzzle at 16: a tenth over true size, for the people's big hands), in seven groups: 0 the frame with the barrel and the
 * grips, 1 the magazine, 2 the slide, 3 the hammer, 4 the trigger, 5 and 6 the rounds in the magazine (brass, bullets). The points were measured on the mesh.
 */
function pistolModel(M) {
  const R = root(), piece = (i, mat) => mesh(BER[i].clone(), mat); // (a copy, as with the AK-47)
  const SL = part(R, R, 'slide'), HM = part(R, R, 'hammer', [0.7, -1.45, 0]), TR = part(R, R, 'trigger', [7.05, -2.75, 0]), MG = part(R, R, 'mag', [2.65, -6.05, 0]);
  R.add(piece(0, M.beretta)); SL.add(piece(2, M.beretta)); HM.add(piece(3, M.beretta)); TR.add(piece(4, M.beretta));
  MG.add(piece(1, M.berettamag), piece(5, M.brass), piece(6, M.copper));
  anchor(R, R, 'muzzle', 16.0, 0); anchor(R, SL, 'eject', 8.8, 1.0, 0.45);                          // the slide is open on top: the case leaves upwards, to the right
  anchor(R, SL, 'slideGrab', 3.0, -0.35, 0);                                                          // the serrations
  anchor(R, R, 'support', 4.2, -7.2, -2.3); anchor(R, R, 'magwell', 1.0, -10.5, 0); anchor(R, MG, 'magGrab', 1.2, -10.4, 0);
  R.userData.grip = [1.2, -7.2]; R.userData.gripOpen = [1.2, -5.2]; R.userData.front = 4.3;                                             // the middle of the grip; its front strap, where the fingers wrap (weaponrig.js)
  R.userData.magAxis = [0.283, 0.959, 0];                                                            // the magazine leans with the grip
  R.userData.hold = { mag: { at: 'magGrab', f: [1, 0, 0], n: [0, 0, 1], d: [0, 0, 2.6], spin: -0.15 } };   // the left hand closes round the foot of the fresh magazine, the rest of it standing out of the fist
  R.userData.reloadAt = [0.0, -0.1, 0.2]; R.userData.belt = [0.15, 0.04, 0.12];                       // where he holds it to reload, and the pouch on his belt (weaponrig.js toChest)
  R.userData.action = { tip: [-0.1, -0.42], run: 3.0, lock: 2.5, rack: 3.2, rest: 0, cock: 0.55, pull: 0.2 };            // cm the slide runs back when fired, is held open, is drawn by hand; radians of the hammer and trigger
  return R;
}

function pistolBuilt(M) { // a 1911-style .45, built from shapes (only if the model above could not be loaded)
  const R = root(), add = (...m) => R.add(...m);
  const SL = part(R, R, 'slide'), HM = part(R, R, 'hammer', [-1.3, 0.3, 0]), TR = part(R, R, 'trigger', [7.9, -2.0, 0]), MG = part(R, R, 'mag'), SS = part(R, R, 'slideStop', [6.4, -0.6, 0]);
  const sl = (...m) => SL.add(...m);
  // the slide
  sl(ext([[0, -1], [0, 1.5], [0.5, 2.1], [16.2, 2.1], [17.1, 1.5], [17.1, -0.2], [16.3, -1]], 2.7, M.blue, { bevel: 0.15 }));
  sl(box(0.3, 2.0, 1.7, 2.75, 1.7, M.blue, { r: 0.1 }), box(15.1, 2.0, 16.4, 2.8, 0.6, M.blue, { r: 0.1 }));                                    // sights
  sl(cylZ(15.75, 2.55, 0.12, -0.15, 0.15, M.brass, 10));                                                                                          // front sight dot
  for (let i = 0; i < 8; i++) both(SL, (z) => { const m = mesh(new THREE.BoxGeometry(0.14, 2.3, 0.1), M.dark); m.position.set(1.0 + i * 0.44, 0.45, z); return m; }, 1.37); // rear serrations
  for (let i = 0; i < 4; i++) both(SL, (z) => { const m = mesh(new THREE.BoxGeometry(0.12, 1.6, 0.1), M.dark); m.position.set(13.4 + i * 0.4, 0.5, z); return m; }, 1.37); // front serrations
  sl(mesh(new THREE.BoxGeometry(4.2, 1.5, 0.08), M.dark));
  const port = SL.children[SL.children.length - 1]; port.position.set(7.9, 0.95, 1.36);                                                             // ejection port
  sl(box(6.4, 0.0, 8.6, 0.6, 0.5, M.steel, { z: 1.45, r: 0.1 }));                                                                                 // extractor
  stamp(SL, ['GOVERNMENT MODEL', 'CAL .45 AUTO'], 11, 1.5, 9.3, 0.55, 1.39, -1);
  stamp(SL, ["MODEL 1911"], 4.6, 0.7, 11.0, 0.95, 1.39, 1);
  // frame, grip, dust cover
  add(ext([[-1.3, -0.95], [7.3, -0.95], [6.7, -2.3], [3.7, -11.0], [-0.7, -11.0], [-0.2, -3.0], [-1.3, -1.1]], 2.3, M.blue, { bevel: 0.12 }));
  add(ext([[7, -0.95], [14.6, -0.95], [14.6, -1.9], [9.9, -1.9], [7, -2.4]], 2.3, M.blue, { bevel: 0.1 }));                                       // dust cover and rail
  add(ext([[-1.3, -0.5], [-3.1, -1.7], [-3.0, -3.8], [-0.9, -3.6]], 2.1, M.blue, { bevel: 0.15 }));                                               // grip safety beavertail
  for (const s of [1, -1]) {                                                                                                                       // checkered walnut panels and screws
    add(ext([[0.3, -2.1], [6.0, -2.1], [3.2, -10.6], [-0.4, -10.6]], 0.3, M.grip, { z: s * 1.38, bevel: 0.08 }));
    add(cylZ(1.5, -3.5, 0.32, s * 1.5, s * 1.72, M.steel, 16), cylZ(1.7, -9.2, 0.32, s * 1.5, s * 1.72, M.steel, 16));
  }
  add(box(-1.1, -11.2, 4.0, -10.6, 2.3, M.blue));                                                                                                  // mainspring housing heel
  add(strip([[6.4, -2.4], [6.1, -4.2], [7.0, -5.4], [8.9, -5.4], [10.2, -4.2], [10.1, -2.1]], 0.45, 1.2, M.blue));                                 // trigger guard
  TR.add(strip([[7.9, -2.0], [7.3, -3.2], [7.1, -4.1]], 0.5, 0.5, M.steel));                                                                       // trigger
  HM.add(ext([[-1.5, -0.9], [-1.9, 0.4], [-1.4, 1.3], [-0.2, 1.2], [-0.1, -0.3]], 0.8, M.dull));                                                  // hammer
  for (let i = 0; i < 4; i++) HM.add(box(-1.85 + i * 0.01, 0.2 + i * 0.25, -1.3 + i * 0.01, 0.38 + i * 0.25, 0.9, M.dark, { r: 0.02 }));
  add(cylX(8.0, 17.95, 0.62, 0.15, 0, M.steel), cylX(17.85, 17.95, 0.36, 0.15, 0, M.dark));                                                         // barrel (shows when the slide is back) and bore
  add(cylX(15.4, 17.15, 0.95, 0.15, 0, M.blue), cylX(8.2, 14.4, 0.16, -0.05, 0, M.steel));                                                          // bushing, recoil spring guide
  SS.add(box(6.3, -0.85, 8.9, -0.3, 0.3, M.steel, { z: 1.5, r: 0.1 }));                                                                           // slide stop
  add(ext([[1.6, -0.1], [3.2, -0.1], [3.4, 0.5], [1.4, 0.55]], 0.3, M.steel, { z: 1.5 }));                                                         // thumb safety
  add(cylZ(6.4, -3.5, 0.42, 1.1, 1.45, M.dull, 16));                                                                                               // magazine catch
  // the magazine: a steel box leaning with the grip, a floor plate and the top round showing when it is out
  const lean = new THREE.Group(); lean.position.set(2.1, -7.2, 0); lean.rotation.z = -0.21; MG.add(lean);
  lean.add(box(-1.62, -4.7, 1.62, 4.5, 2.0, M.blue, { r: 0.3 }), box(-2.05, -5.6, 2.05, -4.6, 2.5, M.blue, { r: 0.25 }));
  for (const [x, z] of [[0.5, 0.4], [-0.5, -0.4]]) { lean.add(cylY(x, 4.0, 5.9, 0.56, z, M.brass, 14)); lean.add(cylY(x, 5.9, 6.9, 0.5, z, M.copper, 14)); }
  for (let i = 0; i < 5; i++) both(lean, (z) => { const m = mesh(new THREE.BoxGeometry(0.2, 0.2, 0.1), M.dark); m.position.set(-0.7, -1.5 + i * 1.7, z); return m; }, 1.0);
  R.userData.magAxis = [Math.sin(0.21), Math.cos(0.21), 0];
  anchor(R, R, 'muzzle', 18.0, 0.15); anchor(R, SL, 'eject', 8.0, 1.3, 1.6); anchor(R, SL, 'slideGrab', 3.3, 0.4, 0);
  anchor(R, R, 'support', 5.4, -6.2, -2.3); anchor(R, R, 'magwell', 1.2, -11.6, 0); anchor(R, lean, 'magGrab', 0, -1.5, -1.2);
  R.userData.grip = [2.6, -5.0];
  return R;
}

/** The gun in the revolver's place (its id in the shop and in saved games is still `revolver`): the Mauser C96. */
function revolver(M) { return MAU && M.mauser ? mauserModel(M) : revolverBuilt(M); }

/**
 * The Mauser C96 from assets/guns ("Mauser C96 Pistol" by TwilightFox, CC BY 4.0; its bolt closed and its pieces cut apart in Blender: tools/mauser).
 * It is already in the gun frame (cm, bore on y = 0, the rear of the receiver at x = 0, muzzle at 28.8: a tenth over true size, like the Beretta), in five
 * groups: 0 the frame, barrel, grip and sights, 1 the bolt, 2 the hammer (cocked), 3 the trigger, 4 a round, lying where the open action shows the next one.
 * It says so itself how it moves (userData.kind: SPEC and ANIM in weaponrig.js): it loads itself, and is filled from above with a clip of ten.
 */
function mauserModel(M) {
  const R = root(), piece = (i) => mesh(MAU[i].clone(), M.mauser); // (a copy, as with the AK-47)
  const BO = part(R, R, 'bolt'), HM = part(R, R, 'hammer', [-0.73, -3.52, 0]), TR = part(R, R, 'trigger', [4.38, -4.36, 0]), RN = part(R, R, 'round');
  R.add(piece(0)); BO.add(piece(1)); HM.add(piece(2)); TR.add(piece(3)); RN.add(piece(4));
  RN.visible = false;                                                                                // (inside the closed action)
  anchor(R, R, 'muzzle', 28.8, 0); anchor(R, R, 'eject', 11.6, 0.9, 0.3);                            // the action is open on top: the case leaves upwards, to the right
  anchor(R, BO, 'boltGrab', -0.8, 0.3, 0); anchor(R, R, 'port', PORT[0], PORT[1], 0);                 // the ribbed wings at the back of the bolt; where the clip stands
  anchor(R, R, 'support', 0.8, -8.8, -2.3);
  R.userData.kind = 'mauser';
  R.userData.grip = [-1.1, -8.8]; R.userData.front = 0.9;                                            // the top of the broom handle; its front, where the fingers wrap (weaponrig.js)
  R.userData.reloadAt = [-0.02, -0.17, 0.35]; R.userData.reloadSeated = [0.06, -0.06, 0.2]; R.userData.belt = [0.15, 0.04, 0.12];                   // where he holds it to reload (well in front of him: a long gun, and in first person it must not touch the eye), where in a seat (nearer and to the left, beside the steering wheel and not through it), and the pouch on his belt (weaponrig.js toChest)
  R.userData.hold = { clip: { f: [0.15, -0.25, 1], n: [0, -1, -0.25], d: [0, 0, 0] }, bolt: { f: [0.1, -0.2, 1], n: [0.2, -1, -0.2], d: [0, 0, 0] } }; // the left hand reaches over from the left, the palm down
  R.userData.action = { run: 2.67, fall: 0.8, pull: 0.22 };                                          // cm the bolt runs; radians the hammer falls, and of the trigger
  R.userData.clip = () => clipOfTen(M);
  return R;
}
/** Where the lowest round of a clip standing in the Mauser lies, and how far apart the rounds are (cm). */
const PORT = [12.1, -0.1], PITCH = 0.98;
/** A clip of ten rounds for the Mauser: a steel strip with the rounds one above the other, noses forward; the origin is in the lowest round. */
function clipOfTen(M) {
  const g = new THREE.Group(), strip = new THREE.Group(), H = PITCH * 10, x = -1.62; g.add(strip); g.userData = { strip, rounds: [], pitch: PITCH };
  strip.add(box(x - 0.06, -0.55, x + 0.02, H - 0.1, 0.94, M.dull, { r: 0.02, bevel: 0.01 }));                                                   // the strip behind the cases, its edges folded over their rims
  for (const z of [0.5, -0.5]) strip.add(box(x - 0.06, -0.55, x + 0.26, H - 0.1, 0.06, M.dull, { z, r: 0.02, bevel: 0.01 }));
  const geo = MAU[4].clone().translate(-PORT[0], -PORT[1], 0);
  for (let i = 0; i < 10; i++) { const r = mesh(geo, M.mauser); r.position.y = i * PITCH; g.add(r); g.userData.rounds.push(r); }
  return g;
}

function revolverBuilt(M) { // a .357 with a six-inch barrel, built from shapes (only if the Mauser above could not be loaded)
  const R = root(), add = (...m) => R.add(...m), cy = -0.3, cx = 5.4, by = 1.0;
  const HM = part(R, R, 'hammer', [-0.6, 1.5, 0]), TR = part(R, R, 'trigger', [2.5, -1.8, 0]), CR = part(R, R, 'crane', [cx, -2.5, -0.9]), SP = part(R, CR, 'spin', [cx, cy, 0]), ER = part(R, R, 'ejector', [9.6, -0.7, 0]);
  // the frame: a top strap over the cylinder window, the standing breech behind it, and the yoke in front; the window is open on both sides
  add(box(-0.9, 1.7, 9.8, 2.7, 3.0, M.blue));                                                                                                // top strap
  add(ext([[-1.0, 2.7], [3.2, 2.7], [3.2, -3.9], [1.2, -4.0], [-0.6, -0.8]], 3.0, M.blue));                                                  // rear frame
  add(box(7.5, -2.5, 9.8, 1.8, 3.0, M.blue));                                                                                                // yoke
  add(box(2.6, -3.2, 7.6, -2.45, 2.6, M.blue));                                                                                              // floor of the window
  stamp(R, ['.357 MAGNUM'], 5.6, 0.9, 1.4, 1.0, 1.52, 1, { w: 512, h: 80 });
  stamp(R, ['COLT · PYTHON'], 5.6, 0.9, 1.4, 1.0, 1.52, -1, { w: 512, h: 80, font: 'bold 30px "Courier New", monospace' });
  // the cylinder (axis along the barrel) swings out sideways on its crane and spins on its axis; it carries six chambers, flutes and the star ejector
  const L0 = cx - 2.2, L1 = cx + 2.2;
  CR.add(box(cx - 0.9, -3.0, cx + 0.9, -2.45, 1.0, M.blue, { r: 0.15 }), cylX(cx - 2.6, cx + 2.8, 0.34, cy, 0, M.steel, 0.34, 14));            // the crane arm and the cylinder axle
  SP.add(cylX(L0, L1, 1.92, cy, 0, M.blue, 1.92, 56), cylX(L0 - 0.15, L0, 1.7, cy, 0, M.nickel, 1.7, 40), cylX(L1, L1 + 0.14, 1.0, cy, 0, M.steel, 1.0, 24));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 2, py = cy + Math.sin(a) * 1.3, pz = Math.cos(a) * 1.3;
    SP.add(cylX(L0 - 0.01, L0 + 1.4, 0.5, py, pz, M.dark, 0.5, 18), cylX(L1 - 0.4, L1 + 0.01, 0.46, py, pz, M.dark, 0.46, 18));               // chamber mouths at both ends
    const b = a + Math.PI / 6, fl = mesh(new THREE.BoxGeometry(3.4, 0.55, 0.28), M.dark);                                                     // flutes
    fl.position.set(cx - 0.2, cy + Math.sin(b) * 1.86, Math.cos(b) * 1.86); fl.rotation.x = -b + Math.PI / 2; SP.add(fl);
  }
  SP.add(cylX(L0 - 0.3, L0 + 0.05, 0.9, cy, 0, M.steel, 0.9, 6));                                                                              // star ejector
  add(cylX(9.6, 24.2, 0.95, by, 0, M.blue, 0.82), cylX(24.1, 24.25, 0.5, by, 0, M.dark));                                                    // barrel
  add(box(9.6, -0.4, 20.5, 0.5, 1.7, M.blue, { r: 0.3 }));                                                                                   // under-barrel lug
  ER.add(cylX(9.6, 20.2, 0.28, -0.7, 0, M.steel), cylX(20.0, 20.8, 0.46, -0.7, 0, M.steel));                                                 // ejector rod and its knob
  add(box(9.8, by + 0.85, 24.0, by + 1.35, 0.65, M.dull, { r: 0.1 }));                                                                       // rib
  add(ext([[21.4, 1.9], [24.2, 1.9], [24.2, 2.95], [23.4, 2.95]], 0.5, M.blue), box(0.2, 2.65, 1.9, 3.3, 1.5, M.blue, { r: 0.1 }));            // sights
  HM.add(ext([[-0.9, 1.4], [-2.4, 2.4], [-2.8, 3.1], [-1.6, 3.2], [-0.4, 2.3]], 0.95, M.dull));                                              // hammer
  TR.add(strip([[2.5, -1.8], [2.2, -3.2]], 0.5, 0.5, M.steel));
  add(strip([[1.0, -3.2], [2.2, -4.9], [4.9, -5.0], [6.4, -3.6], [6.7, -2.5]], 0.45, 1.3, M.blue));                                          // trigger guard
  add(ext(spline([[-0.6, -0.6], [2.9, -2.2], [2.3, -6.0], [1.3, -10.0], [0.1, -12.3], [-1.4, -12.8], [-2.9, -12.1], [-3.9, -9.8], [-3.7, -6.0], [-2.5, -3.0], [-0.6, -0.6]], 44), 3.2, M.wood, { bevel: 0.2 }));
  for (const s of [1, -1]) add(cylZ(0.2, -5.5, 0.55, s * 1.55, s * 1.7, M.brass, 24));                                                        // medallions
  anchor(R, R, 'muzzle', 24.3, by); anchor(R, SP, 'eject', cx, cy, 0); anchor(R, SP, 'cylinderGrab', cx, cy, -1.9);
  anchor(R, R, 'support', 1.2, -8.0, -2.6); anchor(R, R, 'cylinder', cx, cy, -2.4);
  R.userData.grip = [-0.9, -7.0]; R.userData.cylinder = { x: cx, y: cy, rounds: 6 };
  return R;
}

function smg(M) { return TOM && M.tommy && M.tdrum ? smgModel(M) : smgBuilt(M); }

/**
 * The Thompson M1928 from assets/guns ("Tommy Gun" by lokeig, CC BY-NC 4.0, converted from the FBX the user sent: 17 000 triangles, two 2K PBR texture sets, one for the gun and one for
 * the drum). It is already in the gun frame (cm, bore on y = 0, the rear of the receiver at x = 0, muzzle at 63.3), in four groups: 0 the body,
 * 1 the 50-round drum with its neck (its faces to the front and the back: tools/tommy), 2 the cocking knob, 3 the trigger. The anchors and the grips
 * were measured on the mesh.
 */
function smgModel(M) {
  const R = root(), piece = (i, mat) => mesh(TOM[i].clone(), mat); // (a copy: consolidate() and the picture renderer dispose what they are given)
  const KN = part(R, R, 'knob'), DR = part(R, R, 'mag', [26.3, -8.7, 0]), TR = part(R, R, 'trigger', [20.3, -4.2, 0]);
  R.add(piece(0, M.tommy)); DR.add(piece(1, M.tdrum)); KN.add(piece(2, M.tommy)); TR.add(piece(3, M.tommy));
  anchor(R, R, 'muzzle', 63.4, 0); anchor(R, R, 'eject', 26.0, -0.8, 2.25);                         // the compensator; the ejection port, on the right of the receiver
  anchor(R, R, 'support', 40.4, -9.4, 0);                                                           // the vertical foregrip (the left hand's palm and fingers go round it)
  anchor(R, KN, 'knobGrab', 23.4, 2.4, 0);                                                           // the cocking knob on top of the receiver (it rides with the knob)
  anchor(R, R, 'magwell', 26.3, -7.8, 0); anchor(R, DR, 'magGrab', 26.4, -13.2, -4.5);             // the well; the drum's rim, low on the left (it rests in the hand there)
  R.userData.grip = [14.6, -9.0]; R.userData.magAxis = [0, 0, 1];                                    // the middle of the pistol grip; the drum slides into the well from the left
  R.userData.front = 17.8;                                                                          // the front strap of the pistol grip, where the fingers wrap (weaponrig.js)
  R.userData.carrier = 11;                                                                          // how far the cocking knob can be drawn back
  R.userData.butt = [-18.0, -4.5];                                                                  // the part of the butt that goes into the right shoulder (the last 3 cm of the stock stand out behind it)
  R.userData.twist = 1.4;                                                                           // the longer gun is held more bladed, so that the left hand can reach the foregrip (humans.js)
  R.userData.pouch = [10, -40, -26];                                                                // where the spare drum is on the belt
  R.userData.reloadSeated = [-0.14, 0.02, 0.16];                                                    // where he holds it to reload in a car or on a motorbike (weaponrig.js toChest)
  R.userData.handAt = [1, 1, 0.25];                                                                  // the pistol grip a little nearer the palm and up: where the fingers just close on it (cm, hand frame; fitted, see weaponrig.js placePalm)
  R.userData.hold = { support: { f: [1, 0, 0], n: [0, 0, 1], d: [-1, 0, 0], spin: -0.3, tilt: 0.2 }, mag: { at: 'magGrab', f: [0.45, -0.63, 0.63], n: [0, 0.71, 0.71], d: [0, 0, 0] }, knob: { at: 'knobGrab', f: [1, 0, 0], n: [0, -1, 0], d: [0, -2.25, -0.25], spin: -0.15, tilt: 0.05 } };                       // the left hand grips the front grip from its left: the fingers go forward and round it (weaponrig.js leftHand)
  return R;
}

function smgBuilt(M) { // a Thompson with a drum, built from shapes (only if the model above could not be loaded)
  const R = root(), add = (...m) => R.add(...m);
  const KN = part(R, R, 'knob'), DR = part(R, R, 'mag', [31, -10.6, 0]), TR = part(R, R, 'trigger', [24.2, -1.8, 0]), SW = part(R, R, 'safety', [18, 3, 0]);
  add(box(10, -1.7, 38.5, 3.3, 4.0, M.blue, { r: 0.5 }));                                                                                     // receiver
  add(box(10.5, 0.2, 33, 2.8, 4.15, M.dull, { r: 0.4 }));
  both(R, (z) => { const m = mesh(new THREE.BoxGeometry(11, 1.7, 0.08), M.dark); m.position.set(24, 1.6, z); return m; }, 2.04);
  stamp(R, ['THOMPSON', 'SUBMACHINE GUN · CAL .45'], 12, 1.4, 23.5, -0.3, 2.04, 1);
  stamp(R, ['AUTO-ORDNANCE · MODEL 1928'], 12, 0.7, 23.5, -0.3, 2.04, -1, { font: 'bold 30px "Courier New", monospace' });
  add(cylX(38, 52.5, 1.1, 0.8, 0, M.blue));                                                                                                  // barrel
  for (let i = 0; i < 14; i++) add(cylX(38.4 + i * 0.9, 38.4 + i * 0.9 + 0.38, 1.85, 0.8, 0, M.blue, 1.85, 36));                                 // cooling fins
  add(cylX(51.8, 58.5, 1.55, 0.8, 0, M.steel), cylX(58.4, 58.55, 0.8, 0.8, 0, M.dark));                                                      // Cutts compensator
  for (let i = 0; i < 3; i++) add(box(53.2 + i * 1.5, 2.1, 54.2 + i * 1.5, 2.5, 1.6, M.dark, { r: 0.05 }));
  add(box(56.2, 2.3, 57.2, 4.0, 0.5, M.blue, { r: 0.1 }), ext([[30, 3.2], [35.5, 3.2], [35.5, 4.0], [31.5, 5.2], [30, 5.0]], 1.2, M.blue));    // sights
  KN.add(box(21.6, 3.2, 24.6, 4.6, 1.5, M.steel, { r: 0.4 }), box(20.8, 3.1, 25.4, 3.35, 0.9, M.dull, { r: 0.05 }));                         // cocking knob
  add(ext([[40, -1.7], [46, -1.7], [45.4, -11], [41.2, -11.4]], 3.2, M.woodDark, { bevel: 0.3 }));                                          // vertical foregrip
  add(ext([[14.2, -1.7], [20.4, -1.7], [18.2, -13.0], [13.0, -12.6]], 3.3, M.wood, { bevel: 0.25 }));                                       // pistol grip
  add(ext([[10, 3.1], [2, 2.7], [-12, 1.2], [-23, -0.6], [-24.4, -8.4], [-23.2, -10.0], [-14, -7.6], [-4, -4.6], [10, -1.7]], 3.4, M.wood, { bevel: 0.3 })); // stock
  add(strip([[-22.6, -0.4], [-24.6, -8.4], [-23.4, -10.1]], 0.7, 3.4, M.rubber));
  add(strip([[26.4, -1.7], [26.7, -4.7], [24.6, -5.9], [21.4, -5.6], [20.3, -3.5]], 0.5, 1.4, M.blue));                                      // trigger guard
  TR.add(strip([[24.2, -1.8], [23.8, -3.7]], 0.5, 0.5, M.steel));
  SW.add(ext([[17, 2.6], [19.2, 2.6], [19.2, 3.4], [17, 3.4]], 0.5, M.dull, { z: 2.1 }));                                                    // fire selector
  add(box(26.5, -6.0, 36.0, -1.6, 3.8, M.blue, { r: 0.4 }));                                                                                   // magazine well
  // the 50-round drum
  DR.add(cylX(28.45, 33.55, 6.2, -10.6, 0, M.blue, 6.2, 64), cylX(33.5, 33.7, 6.0, -10.6, 0, M.dull, 6.0, 64), cylX(33.6, 34.0, 1.2, -10.6, 0, M.steel, 1.2, 24)); // (its faces to the front and the back)
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, m = mesh(new THREE.BoxGeometry(0.15, 3.6, 0.6), M.dull); m.position.set(33.72, -10.6 + Math.cos(a) * 3.5, Math.sin(a) * 3.5); m.rotation.x = a; DR.add(m); }
  DR.add(box(28.4, -6.2, 33.6, -4.2, 2.8, M.blue, { r: 0.3 }));                                                                                // the drum's neck
  anchor(R, R, 'muzzle', 58.6, 0.8); anchor(R, R, 'eject', 28, 1.8, 2.0); anchor(R, R, 'support', 43.5, -6.5, -1.9); anchor(R, KN, 'knobGrab', 23.1, 4.2, 0);
  anchor(R, R, 'magwell', 31, -4.5, 0); anchor(R, DR, 'magGrab', 31, -10.6, -6.2);
  R.userData.grip = [16.6, -7.0]; R.userData.magAxis = [0, 1, 0];
  return R;
}

function shotgun(M) { return REM && M.remington ? shotgunModel(M) : shotgunBuilt(M); }

/**
 * The Remington 31 from assets/guns ("Classic Shotgun - Remington M31" by minghauLoh, CC BY 4.0, cut into the pieces that move: tools/remington). In
 * the gun frame (cm, bore on y = 0, the back of the receiver at x = 0, the butt plate at -33, the muzzle at 67.8), in five groups: 0 the body, 1 the
 * pump with its action bar, 2 the bolt, 3 the trigger, 4 the lifter (the plate in the loading port underneath). `round` is a shell lying in the open
 * action. The points were measured on the mesh.
 */
function shotgunModel(M) {
  const R = root(), piece = (i) => mesh(REM[i].clone(), M.remington); // (a copy, as with the AK-47)
  const PU = part(R, R, 'pump'), BO = part(R, R, 'bolt'), TR = part(R, R, 'trigger', [2.6, -4.4, 0]), LI = part(R, R, 'lifter', [9.9, -4.0, 0]), RO = part(R, R, 'round');
  const inside = (i) => mesh(REM[i].clone(), M.hollow); // (its pieces are thin shells: black from inside, through the open port, and in first person, where the lens cuts into the receiver)
  R.add(piece(0), inside(0)); PU.add(piece(1), inside(1)); BO.add(piece(2), inside(2)); TR.add(piece(3)); LI.add(piece(4), inside(4)); const shell = cartridge(M, 'shotgun'); shell.position.x = 20.6; RO.add(shell); R.userData.parts.round.visible = false; // (in the chamber, out of sight until the action opens)
  R.add(cylX(19.2, 19.3, 1.4, 0, 0, M.dark), cylX(19.2, 19.3, 1.2, -3.0, 0, M.dark));                // (and no daylight through the barrel and the magazine tube)
  anchor(R, R, 'muzzle', 67.9, 0); anchor(R, R, 'eject', 13.2, 0, 1.7);                            // the port on the right
  anchor(R, PU, 'support', 31, -3.6, -1.5); anchor(R, PU, 'pumpGrab', 31, -3.6, -1.5);         // the left hand round the back half of the forend (it rides with it)
  anchor(R, R, 'gate', 13.2, -4.2, 0);                                                              // the loading port, underneath
  R.userData.grip = [-4.0, -3.4]; R.userData.front = -2.5;                                          // the wrist of the stock, just behind the trigger; its underside, where the fingers wrap (weaponrig.js)
  R.userData.butt = [-32.8, -8.5];                                                                   // the part of the butt plate that goes into the shoulder
  R.userData.rake = 0.25; R.userData.handAt = [0.2, 0.6, 3.4];
  R.userData.elbow = [-1, -0.3, -0.1];                                                               // (as with the Kar98k: a stock's wrist is held with the elbow out)
  R.userData.twist = 1.7;                                                                            // bladed a little more than the other long guns: the forend is far out, and the left hand has to reach it
  R.userData.carry = [0.12, 0.4, 0.2];                                                               // a long barrel: the muzzle carried higher (as the Kar98k's)
  R.userData.hold = { support: { f: [0, -0.53, 0.848], n: [0, 0.848, 0.53], d: [2.75, 3, 0], spin: -0.15, tilt: -0.1 }, shell: { f: [0.35, 0.1, 1], n: [0, 1, 0], d: [0, 0, 0] } };   // (as on the AK; and from below, the palm up, a shell on the fingers)
  R.userData.belt = [0.15, 0.04, 0.12];                                                              // the pouch on his belt (from the hips, m)
  R.userData.action = { pump: 8.8, slack: 1.4, run: 7, sink: 0.5, face: 17.0, lift: 0.3, port: [13.2, -4.6, 0], over: [12, -12, -6], tube: [22, -3.0, 0] };   // cm the pump runs, how much of that before the bolt comes along, cm the bolt runs and sinks, where its face is when shut; radians the lifter gives; where a shell is pressed in, where the hand comes from, and the magazine tube
  return R;
}

function shotgunBuilt(M) { // a pump gun built from shapes (only if the model above could not be loaded)
  const R = root(), add = (...m) => R.add(...m);
  const PU = part(R, R, 'pump'), TR = part(R, R, 'trigger', [6.4, -2.4, 0]), SH = part(R, R, 'safety');
  add(box(0, -2.5, 14.5, 3.4, 3.4, M.blue, { r: 0.7 }));                                                                                      // receiver
  both(R, (z) => { const m = mesh(new THREE.BoxGeometry(6, 1.8, 0.08), M.dark); m.position.set(8, 1.6, z); return m; }, 1.7);
  stamp(R, ['PUMP ACTION', '12 GAUGE'], 8, 1.3, 7.2, -0.5, 1.71, 1); stamp(R, ['PUMP · 12 GA · FULL CHOKE'], 9, 0.7, 7.2, -0.5, 1.71, -1, { font: 'bold 30px "Courier New", monospace' });
  add(cylX(14, 63, 1.0, 1.4, 0, M.blue, 0.92), cylX(62.9, 63, 0.7, 1.4, 0, M.dark), box(14, 2.25, 62, 2.6, 0.8, M.dull, { r: 0.1 }));       // barrel and rib
  add(cylX(14, 56, 0.85, -1.0, 0, M.blue), cylX(55.8, 57, 1.05, -1.0, 0, M.dull));                                                            // magazine tube and cap
  PU.add(box(24, -2.9, 42, 0.5, 3.7, M.woodDark, { r: 1.0, bevel: 0.25 }), box(23.6, -1.4, 24.4, 0.4, 2.0, M.blue, { r: 0.05 }));             // pump (the forend)
  for (let i = 0; i < 9; i++) both(PU, (z) => { const m = mesh(new THREE.BoxGeometry(0.12, 3.1, 0.1), M.dark); m.position.set(26.5 + i * 1.6, -1.2, z); return m; }, 1.88);
  PU.add(cylX(24.4, 31, 0.28, 0.4, -1.0, M.steel), cylX(24.4, 31, 0.28, 0.4, 1.0, M.steel));                                                  // action bars
  add(box(50.6, -1.9, 52.4, 2.9, 2.2, M.dull, { r: 0.3 }), ball(62.0, 2.7, 0, 0.32, M.brass));                                              // barrel band, bead
  add(ext([[0, 3.1], [-8, 2.9], [-22, 0.9], [-34, -1.8], [-35.4, -8.8], [-33.8, -9.6], [-22, -5.2], [-8, -2.7], [0, -2.5]], 3.5, M.wood, { bevel: 0.3 })); // stock
  add(strip([[-34.6, -1.9], [-35.4, -8.9]], 1.2, 3.5, M.rubber));
  add(strip([[9.6, -2.6], [9.3, -4.8], [7.4, -5.8], [3.4, -5.6], [2.2, -3.5], [2.2, -2.4]], 0.5, 1.4, M.blue));                              // trigger guard
  TR.add(strip([[6.4, -2.4], [6.2, -4.0]], 0.5, 0.5, M.steel));
  add(box(6.5, -2.75, 11.5, -2.3, 3.0, M.dark, { r: 0.05 }));                                                                                 // loading gate
  SH.add(box(9.2, -3.1, 10.4, -2.4, 1.2, M.steel, { z: 0, r: 0.1 }));
  anchor(R, R, 'muzzle', 63.1, 1.4); anchor(R, R, 'eject', 8.0, 1.8, 1.7); anchor(R, PU, 'support', 33, -1.9, -1.9); anchor(R, PU, 'pumpGrab', 33, -1.0, -1.9);
  anchor(R, R, 'gate', 9, -2.8, 0);
  R.userData.grip = [-3.0, -0.4];
  return R;
}

function rifle(M) { return AK && M.ak47 ? rifleModel(M) : rifleBuilt(M); }

/**
 * The AK-47 from assets/guns: the body, and three moving parts cut from it (the magazine, which rocks off its front lug; the bolt carrier with the
 * charging handle, which runs 7.4 cm back; the trigger, on its pin). The anchors and the grip were measured on the mesh.
 */
function rifleModel(M) {
  const R = root(), piece = (i) => mesh(AK[i].clone(), M.ak47); // (a copy: consolidate() and the picture renderer dispose what they are given)
  const MG = part(R, R, 'mag', [21.2, -1.3, 0]), CH = part(R, R, 'charge'), TR = part(R, R, 'trigger', [8.8, -2.75, 0]);
  R.add(piece(0)); MG.add(piece(1)); CH.add(piece(2)); TR.add(piece(3));
  anchor(R, R, 'muzzle', 64.2, 0); anchor(R, R, 'eject', 17.5, 1.1, 1.9);                        // the slant brake; the ejection port
  anchor(R, R, 'support', 34.5, -0.5, -1.75);                                                     // the left hand under the lower handguard
  anchor(R, CH, 'chargeGrab', 22.0, 1.3, 4.1);                                                    // the charging handle's knob (it rides with the carrier)
  anchor(R, R, 'magwell', 17.8, -2.3, 0); anchor(R, MG, 'magGrab', 19.0, -7.5, -1.35);            // the well; the left side of the magazine
  R.userData.grip = [3.1, -7.3]; R.userData.magAxis = [-0.08, 1, 0];                              // the middle of the pistol grip; the magazine's way in
  R.userData.front = 5.18;                                                                        // the front strap of the grip, where the fingers wrap (weaponrig.js)
  R.userData.carrier = 7.4;                                                                       // how far the bolt carrier runs back
  R.userData.handAt = [1, 0, 1.25];                                                                 // (fitted: the fingers close on the pistol grip without sinking in)
  R.userData.hold = { support: { f: [0, -0.53, 0.848], n: [0, 0.848, 0.53], d: [2.75, 3, 0], spin: -0.15, tilt: -0.1 }, mag: { at: 'magGrab', f: [1, 0, 0], n: [0, 0, 1], d: [0.5, 0.5, 1.5], spin: -0.15, tilt: -0.5 }, charge: { at: 'chargeGrab', f: [0, 0, 1], n: [0, -1, 0], d: [-5, -1, 1] } };                     // the left hand cups the handguard from below and to its left (the palm turned up and a third of the way round), the fingers go under it and up its right side, below the top (weaponrig.js leftHand)
  R.userData.twist = 1.4;                                                                         // bladed like the Tommy, so that the left hand reaches the middle of the handguard (humans.js)
  R.userData.butt = [-22.4, -2.6];                                                                // the part of the butt plate that goes into the shoulder
  R.userData.pouch = [-23, -43, -26];                                                             // the magazine pouch on the belt, held at the low ready
  return R;
}

function rifleBuilt(M) { // the AK built from shapes (only if the model above could not be loaded)
  const R = root(), add = (...m) => R.add(...m);
  const MG = part(R, R, 'mag', [27.4, -1.8, 0]), CH = part(R, R, 'charge'), TR = part(R, R, 'trigger', [21.2, -1.8, 0]), SE = part(R, R, 'selector', [14, 0.5, 0]);
  add(box(0, -1.8, 27.5, 4.2, 3.4, M.parkerized, { r: 0.5 }));                                                                                 // receiver
  add(ext([[-0.2, 4.0], [1, 4.8], [10, 5.0], [24, 4.8], [27.7, 4.0]], 3.5, M.parkerized, { bevel: 0.2 }));                                     // dust cover
  for (const x of [5, 11, 17]) add(box(x, 4.7, x + 0.35, 5.15, 3.4, M.parkerized, { r: 0.05 }));
  both(R, (z) => { const m = mesh(new THREE.BoxGeometry(9, 1.8, 0.08), M.dark); m.position.set(11, 2.5, z); return m; }, 1.72);
  stamp(R, ['AK-47', '7.62×39'], 6.5, 1.5, 21.5, 1.4, 1.76, 1); stamp(R, ['1970 · CAL 7.62'], 7, 0.8, 21.5, 1.4, 1.76, -1, { font: 'bold 30px "Courier New", monospace' });
  add(cylX(27, 59, 0.78, 2.45, 0, M.parkerized), cylX(55.6, 63, 1.0, 2.45, 0, M.steel), cylX(62.9, 63.05, 0.55, 2.45, 0, M.dark), box(58.4, 2.8, 60.6, 3.3, 1.5, M.dark, { r: 0.05 })); // barrel, brake
  add(cylX(41, 58, 0.52, 0.6, 0, M.dull));                                                                                                    // gas tube below the barrel
  add(ext([[27.2, -0.2], [44.8, 0.6], [44.8, 2.5], [27.2, 2.5]], 3.7, M.akWood, { bevel: 0.3 }));                                              // lower handguard
  add(ext([[30.4, 2.5], [44.8, 2.5], [44.8, 4.9], [30.4, 5.5]], 3.5, M.akWood, { bevel: 0.35 }));                                              // upper handguard
  for (let i = 0; i < 7; i++) both(R, (z) => { const m = mesh(new THREE.BoxGeometry(0.16, 1.7, 0.1), M.dark); m.position.set(32.5 + i * 1.5, 1.1, z); return m; }, 1.88); // handguard grooves
  add(box(44.8, 1.3, 49.4, 4.9, 2.4, M.dull, { r: 0.3 }), box(47.3, 4.8, 48.3, 6.8, 0.6, M.parkerized, { r: 0.1 }), ring(47.8, 6.0, 1.15, 0.2, 0, M.parkerized));
  add(ext([[27.4, 4.0], [33.2, 4.0], [33.2, 5.2], [30, 6.0], [27.4, 5.2]], 1.6, M.parkerized));                                                // rear sight
  // the curved bakelite magazine on its front lug
  const mag = [[24.0, -1.4], [25.0, -7.0], [28.0, -13.2], [34.2, -18.2]];
  MG.add(strip(mag, 5.2, 2.5, M.bake, { bevel: 0.2 }));
  along(mag, [0.12, 0.28, 0.44, 0.6, 0.76], 4.4, 0.18, 2.6, M.black, 0, MG);                                                                  // ribs
  MG.add(strip([[23.5, -1.2], [24.4, -6.6], [27.5, -12.6], [33.8, -17.6]], 0.5, 2.8, M.steel, { bevel: 0.1, z: 0 }));                           // steel lip reinforcement
  add(ext([[16.4, -1.8], [21.9, -1.8], [19.6, -12.8], [14.8, -12.0]], 3.0, M.black, { bevel: 0.3 }));                                         // pistol grip
  add(strip([[22.8, -1.8], [22.8, -4.7], [20.9, -5.9], [18.2, -5.5], [16.8, -3.2], [16.5, -1.8]], 0.5, 1.3, M.parkerized));                    // trigger guard
  TR.add(strip([[21.2, -1.8], [20.5, -3.9]], 0.5, 0.5, M.steel));
  add(ext([[0, 3.7], [-2, 3.6], [-24, 2.4], [-36.6, 1.3], [-37.5, -6.8], [-36, -8.4], [-22, -4.8], [-8, -3.2], [0, -2.2]], 3.3, M.akWood, { bevel: 0.3 })); // stock
  add(strip([[-36.9, 1.2], [-37.6, -6.8], [-36.2, -8.5]], 0.7, 3.3, M.dull));
  SE.add(box(5, 0.5, 23, 1.0, 0.3, M.steel, { z: 1.85, r: 0.1 }));                                                                             // selector
  CH.add(box(11.5, 2.4, 15.5, 3.4, 0.55, M.steel, { z: 2.0, r: 0.2 }), cylX(11.5, 15.5, 0.38, 3.3, 1.8, M.steel));                              // charging handle
  anchor(R, R, 'muzzle', 63.1, 2.45); anchor(R, R, 'eject', 12, 2.7, 1.9); anchor(R, R, 'support', 37, 0.9, -1.9); anchor(R, CH, 'chargeGrab', 13.5, 3.3, 2.2);
  anchor(R, R, 'magwell', 27, -1.8, 0); anchor(R, MG, 'magGrab', 25.8, -7.0, -1.5);
  R.userData.grip = [18.2, -6.0]; R.userData.magAxis = [-0.09, 1, 0];
  return R;
}

function sniper(M) { return KAR && M.kar98k ? sniperModel(M) : sniperBuilt(M); }

/**
 * The scoped Kar98k from assets/guns ("Kar98k" by Kvark025, CC BY 4.0, its bolt closed and cut into the pieces that move: tools/kar98k). True to
 * size, already in the gun frame (cm, bore on y = 0, the butt plate at x = -39, the muzzle at 72), in five groups: 0 the body, 1 the bolt's cocking
 * piece, safety and extractor (they slide), 2 the bolt with its handle (it turns and slides), 3 the trigger, 4 the rounds in the magazine.
 * The points were measured on the mesh.
 */
function sniperModel(M) {
  const R = root(), piece = (i) => mesh(KAR[i].clone(), M.kar98k); // (a copy, as with the AK-47)
  const BS = part(R, R, 'bolt'), BT = part(R, BS, 'boltTurn'), TR = part(R, R, 'trigger', [-2.0, -5.6, 0]), RN = part(R, R, 'rounds');
  R.add(piece(0)); BS.add(piece(1)); BT.add(piece(2)); TR.add(piece(3)); RN.add(piece(4));
  anchor(R, R, 'muzzle', 72.2, 0); anchor(R, R, 'eject', 6.5, 1.0, 1.1);                          // the case leaves to the right, under the scope
  anchor(R, R, 'support', 19.5, -2.6, -1.5);                                                       // the left hand under the fore-end, ahead of the magazine
  anchor(R, BT, 'boltGrab', -0.1, -2.6, 3.0); anchor(R, R, 'magwell', 6.8, 0.9, 0);                // the bolt's knob; the open action, where the rounds are pressed in
  R.userData.grip = [-7.5, -4.6]; R.userData.front = -6.0;                                         // the wrist of the stock, just behind the trigger; its underside, where the fingers wrap (weaponrig.js)
  R.userData.butt = [-38.5, -7.5];                                                                  // the part of the butt plate that goes into the shoulder: high, so that the scope comes up to the eye
  R.userData.rake = 0.25; R.userData.handAt = [0.2, 0.6, 3.4];                                      // the hand comes along the stock from behind, the thumb over its wrist, the fingers round it (fitted: leaning the other way, the hand folds down over the stock and the wrist breaks)
  R.userData.elbow = [-1, -0.3, -0.1];                                                              // the elbow out to the side: a rifle stock's wrist is too high to be held with it hanging (as a pistol grip is)
  R.userData.twist = 1.4;                                                                           // bladed like the AK and the Tommy gun
  R.userData.carry = [0.12, 0.45, 0.2];                                                             // a long barrel: the muzzle carried this much higher (radians) standing, and more crouched and running, so that it stays off the ground
  R.userData.hold = { support: { f: [0, -0.53, 0.848], n: [0, 0.848, 0.53], d: [2.75, 3, 0], spin: -0.15, tilt: -0.1 }, round: { f: [0.15, -0.25, 1], n: [0, -1, -0.25], d: [0, 0, 0] } };   // (as on the AK; and reaching in under the scope from the left, the palm down, a round in the fingers)
  R.userData.belt = [0.15, 0.04, 0.12];                                                            // the cartridge pouch on his belt (from the hips, m: weaponrig.js)
  R.userData.action = { hand: true, run: 10.38, lift: Math.PI / 2, load: [6.8, 1.6, -3.4], over: [6, 2.2, -9], round: [0, -0.4, 2.2] };   // cm the bolt runs, radians its handle lifts; where the left hand presses a round in, where it comes from, the round from the hand; and the right hand works the bolt (weaponrig.js workBolt)
  return R;
}

function sniperBuilt(M) { // a bolt-action with a scope and a folded bipod, built from shapes (only if the model above could not be loaded)
  const R = root(), add = (...m) => R.add(...m);
  const BS = part(R, R, 'bolt'), BT = part(R, BS, 'boltTurn', [0, 3.4, 0.7]), TR = part(R, R, 'trigger', [6.2, -3.6, 0]);
  add(box(-2, 0.2, 14.5, 4.4, 3.2, M.blue, { r: 0.5 }));                                                                                      // receiver
  stamp(R, ['BOLT ACTION', 'CAL 7.62 · 1970'], 9, 1.4, 7, 2.4, 1.64, 1);
  BT.add(cylX(-7, 7, 0.55, 3.4, 0.7, M.steel), strip([[-1.2, 3.3], [-2.6, 1.3], [-3.2, -0.5]], 0.45, 0.45, M.steel, { z: 2.0 }), ball(-3.3, -0.9, 2.0, 0.8, M.black)); // bolt, handle and knob
  add(cylX(14, 81, 1.0, 2.2, 0, M.blue, 0.72), cylX(80.9, 82.6, 0.95, 2.2, 0, M.steel), cylX(82.5, 82.65, 0.5, 2.2, 0, M.dark));              // barrel and muzzle
  add(cylX(-4, 23, 1.5, 7.9, 0, M.blue), cylX(23, 33, 1.5, 7.9, 0, M.blue, 2.6), cylX(33, 33.4, 2.65, 7.9, 0, M.black), cylX(33.3, 33.45, 2.3, 7.9, 0, M.glass));
  add(cylX(-10.5, -4, 2.1, 7.9, 0, M.blue, 1.5), cylX(-10.8, -10.5, 2.15, 7.9, 0, M.black), cylX(-10.6, -10.45, 1.7, 7.9, 0, M.glass));      // scope bells
  add(cylY(9, 9.2, 10.9, 0.95, 0, M.dull), cylZ(9, 7.9, 0.95, 1.3, 2.9, M.dull, 24), ring(14.5, 7.9, 1.9, 0.18, 0, M.dull));                   // turrets
  for (const x of [2, 17]) add(box(x - 1.3, 4.3, x + 1.3, 6.5, 2.2, M.blue, { r: 0.3 }), ring(x, 7.9, 1.6, 0.32, 0, M.dull));                  // rings
  add(ext([[42, -1.8], [30, -2.4], [14, -2.8], [2, -3.6], [-1.6, -6.2], [-3.4, -8.6], [-7.6, -8.8], [-9.6, -6.0], [-14, -4.8], [-30, -5.6], [-44, -9.0], [-45.6, -8.2],
    [-44.8, -0.6], [-33, 2.2], [-20, 4.0], [-15, 4.8], [-8, 4.4], [-2, 3.0], [-2, 0.9], [42, 0.9]], 3.2, M.wood, { bevel: 0.3 }));                // stock
  add(strip([[-45.2, -0.8], [-46.0, -8.4]], 1.1, 3.2, M.rubber));
  add(box(2, -4.8, 12, -3.7, 2.4, M.blue, { r: 0.3 }), strip([[6.2, -3.6], [6.0, -5.8], [3.4, -6.6], [-0.4, -6.2], [-1.4, -4.0]], 0.5, 1.4, M.blue)); // magazine floor plate, trigger guard
  TR.add(strip([[6.2, -3.6], [5.8, -5.0]], 0.5, 0.5, M.steel));
  add(box(36, -1.6, 40, 0.9, 3.4, M.dull, { r: 0.4 }));                                                                                       // bipod mount and legs, folded
  for (const z of [1.6, -1.6]) add(cylX(38, 60, 0.32, -1.3, z, M.dull), box(59, -1.9, 61.5, -0.7, 0.8, M.rubber, { z, r: 0.3 }));
  anchor(R, R, 'muzzle', 82.7, 2.2); anchor(R, R, 'eject', 4, 3.0, 1.2); anchor(R, R, 'support', 27, -3.2, -1.7); anchor(R, BT, 'boltGrab', -3.3, -0.9, 2.0);
  anchor(R, R, 'magwell', 7, -3.7, 0);
  R.userData.grip = [-4.8, -5.8]; R.userData.magAxis = [0, 1, 0];
  return R;
}

function fists(M) { // a clenched fist, its shirt cuff and a gold cufflink (the hand and the cloth are modelled in fist.js)
  const R = root(), add = (...m) => R.add(...m);
  add(buildFist(M));
  R.rotation.y = -0.5;   // turned a little towards us, so that the knuckles and the thumb across the fingers show and not only the side of the hand
  const link = (x, z) => { // the cufflink holding the cuff shut: a gold disc with a raised star, on the side that faces the camera
    const star = [], n = 5; for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.2 : 0.47; star.push([Math.cos(a) * r, Math.sin(a) * r]); }
    const g = new THREE.Group();
    g.add(cylZ(x, 0, 0.7, z - 0.1, z + 0.14, M.brass, 40), ring(x, 0, 0.66, 0.07, z + 0.14, M.brass), ext(star, 0.22, M.brass, { z: z + 0.2, bevel: 0.03 }));
    g.children[2].position.x = x; return g;
  };
  add(link(-11.9, 3.84));
  return R;
}

/** The machete: a forged blade, its edge ground bright, in a worn wooden handle with iron rings. Blade along +x, the edge down. */
function machete(M) {
  const R = root();
  if (MACH && M.machete) R.add(mesh(MACH[0].clone(), M.machete)); // (a copy, as with the AK-47)
  else { // built from shapes, only if the model could not be loaded
    R.add(ext([[4, 1.4], [36, 1.9], [54, 1.8], [47, -1.6], [40, -2.5], [34, -2.5], [4, -1.9]], 0.5, M.steel, { bevel: 0.1 }));
    R.add(ext([[4.6, 1.3], [-14, 1.3], [-21, 0.7], [-20, -4.1], [-15, -2.6], [4.6, -2.3]], 3.4, M.wood, { bevel: 0.9 }));
    R.add(box(1.8, -2.2, 4.3, 1.8, 4.2, M.dull, { r: 0.6 }), box(-15.6, -3, -14.3, 1.4, 4, M.dull, { r: 0.4 }));
  }
  R.userData.grip = [-4.2, -0.35];   // the middle of where the hand closes: the finger grooves
  return R;
}

export const MODELS = { fists, pistol, revolver, smg, shotgun, rifle, sniper, machete };

// ---------------------------------------------------------------------------------------------------------------- cartridges
/** A loose round, in cm, nose towards +x and centred on the origin: pistol, revolver (.357), rifle (7.62×39), sniper (7.92×57) or shotgun (a 12 gauge shell). */
export function cartridge(M, kind = 'pistol') {
  const g = new THREE.Group();
  if (kind === 'shotgun') {
    g.add(cylX(-3.5, 2.6, 1.0, 0, 0, M.hull, 1.0, 14), cylX(-3.5, -2.6, 1.02, 0, 0, M.brass, 1.02, 14), cylX(-3.55, -3.45, 1.1, 0, 0, M.brass, 1.1, 14), cylX(2.6, 3.2, 0.92, 0, 0, M.hull, 0.82, 14));
    return g;
  }
  const L = { pistol: [2.3, 0.55, 1.3], revolver: [3.3, 0.45, 1.7], rifle: [3.9, 0.58, 2.2], sniper: [8.0, 0.6, 5.7] }[kind] || [2.3, 0.55, 1.3];
  const [len, r, caseLen] = L, x0 = -len / 2;
  g.add(cylX(x0, x0 + caseLen, r, 0, 0, M.brass, r * (kind === 'rifle' || kind === 'sniper' ? 0.8 : 0.96), 12), cylX(x0 - 0.1, x0, r * 1.12, 0, 0, M.brass, r * 1.12, 12));
  g.add(cylX(x0 + caseLen, x0 + len, r * 0.88, 0, 0, kind === 'pistol' || kind === 'revolver' ? M.lead : M.copper, r * 0.45, 12));
  return g;
}
/** A fired case: the brass without a bullet. */
export function casing(M, kind = 'pistol') {
  const g = new THREE.Group();
  if (kind === 'shotgun') { g.add(cylX(-3.5, 2.6, 1.0, 0, 0, M.hull, 1.0, 10), cylX(-3.5, -2.6, 1.02, 0, 0, M.brass, 1.02, 10)); return g; }
  const L = { pistol: [1.7, 0.55], acp32: [1.6, 0.42], mauser: [2.5, 0.46], revolver: [3.0, 0.45], rifle: [3.9, 0.58], sniper: [5.7, 0.6] }[kind] || [1.7, 0.55], [len, r] = L;
  g.add(cylX(-len / 2, len / 2, r, 0, 0, M.brass, r * 0.85, 10), cylX(-len / 2 - 0.1, -len / 2, r * 1.12, 0, 0, M.brass, r * 1.12, 10));
  return g;
}

// ---------------------------------------------------------------------------------------------------------------- merging
/**
 * Merge the plain meshes of a built gun (per material) into one mesh each, so a gun is a handful of draw calls and not a few hundred.
 * Moving parts keep their own groups (each merged inside), anchors stay where they are.
 */
export function consolidate(R, mergeGeometries) {
  const flatten = (inner) => {
    const buckets = new Map(), keep = [];
    inner.updateMatrix();
    const walk = (node, parentMatrix) => {
      for (const c of [...node.children]) {
        c.updateMatrix();
        if (c.userData.isPart) { flatten(c.children[0]); continue; }
        const m = parentMatrix.clone().multiply(c.matrix);
        if (c.isMesh) {
          const geo = (c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone()).applyMatrix4(m);
          for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
          if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
          const key = c.material.uuid; if (!buckets.has(key)) buckets.set(key, { material: c.material, geos: [], cast: c.castShadow }); buckets.get(key).geos.push(geo);
          node.remove(c); c.geometry.dispose();
        } else if (!c.isObject3D || c.children.length || c.type === 'Group') { if (c.type === 'Group') walk(c, m); else keep.push(c); }
      }
    };
    walk(inner, new THREE.Matrix4());
    for (const { material, geos } of buckets.values()) {
      const merged = new THREE.Mesh(mergeGeometries(geos), material); merged.castShadow = true; inner.add(merged);
      for (const g of geos) g.dispose();
    }
  };
  flatten(R);
  return R;
}

// ---------------------------------------------------------------------------------------------------------------- pictures
function studio(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.BoxGeometry(80, 40, 80), new THREE.MeshBasicMaterial({ color: '#39434f', side: THREE.BackSide })));
  const panel = (w, h, x, y, z, color, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(44, 14, 0, 18, 12, '#ffffff', 9); panel(18, 18, -26, 4, 18, '#ffe6c8', 7); panel(12, 26, 28, 4, 10, '#c4d8ff', 5); panel(40, 5, 0, 8, 26, '#ffffff', 6);
  panel(36, 8, 0, 4, -28, '#ffffff', 5); panel(50, 40, 0, -18, 0, '#8a7560', 2.2);
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(s, 0.03).texture; pm.dispose();
  return env;
}
/** A soft photo-studio reflection for the metal of the guns in the game world (the scene itself has no environment map). */
export function gunEnvironment(renderer) { return studio(renderer); }

/** Fit an orthographic camera round the tight bounds of a model, seen from the given angle. */
function frame(model, W, H, az, el, pad) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000), box = new THREE.Box3().setFromObject(model), c = box.getCenter(new THREE.Vector3());
  const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  cam.position.copy(c).addScaledVector(d, 200); cam.lookAt(c); cam.updateMatrixWorld(); model.updateMatrixWorld(true);
  const inv = cam.matrixWorldInverse, v = new THREE.Vector3(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  model.traverse((o) => {
    if (!o.isMesh) return; o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox;
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
  });
  const w = x1 - x0, h = y1 - y0, s = Math.max(w / (W * (1 - pad)), h / (H * (1 - pad))), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  Object.assign(cam, { left: cx - (W * s) / 2, right: cx + (W * s) / 2, top: cy + (H * s) / 2, bottom: cy - (H * s) / 2 }); cam.updateProjectionMatrix();
  return cam;
}

export const GUN_VIEWS = {
  hero: { az: 0.42, el: 0.2 },   // three quarters: for the shop and the wheel
  side: { az: 0.1, el: 0.07 },   // nearly flat on: for the small slots
};

/**
 * Draw every gun and return { id: { hero: dataURL, side: dataURL } } (W × H PNGs). Returns {} when there is no WebGL. Each picture is drawn at
 * SS times the size (with multisampling on top) and filtered down, so the edges and the small parts come out clean, also on high-DPI screens.
 */
export function* gunImageJob(W = 720, H = 288, SS = 2) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return; }
  const small = document.createElement('canvas'); small.width = W; small.height = H;
  const g = small.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const picture = () => { g.clearRect(0, 0, W, H); g.drawImage(renderer.domElement, 0, 0, W, H); return small.toDataURL('image/png'); };
  try {
    renderer.setPixelRatio(1); renderer.setSize(W * SS, H * SS, false); renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene(), env = studio(renderer), M = gunMaterials();
    scene.environment = env;
    const key = new THREE.DirectionalLight('#fff1dc', 2.2); key.position.set(-30, 60, 80);
    const fill = new THREE.DirectionalLight('#b9d0ff', 0.7); fill.position.set(70, 10, 40);
    const rim = new THREE.DirectionalLight('#ffffff', 1.4); rim.position.set(0, 40, -70);
    scene.add(key, fill, rim, new THREE.AmbientLight('#ffffff', 0.25));
    for (const [id, build] of Object.entries(MODELS)) {
      const model = build(M); scene.add(model); const views = {};
      for (const [view, { az, el }] of Object.entries(GUN_VIEWS)) {
        const cam = frame(model, W, H, az, el, 0.06);
        renderer.render(scene, cam); views[view] = picture();
      }
      scene.remove(model);
      model.traverse((o) => { o.geometry?.dispose(); if (o.material && !Object.values(M).includes(o.material)) { o.material.map?.dispose(); o.material.dispose(); } }); // the lettering plates own theirs
      yield { id, views };   // (one weapon at a time: the caller can spread the work over the title screen)
    }
    const seen = new Set();
    for (const m of Object.values(M)) { if (seen.has(m)) continue; seen.add(m); for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) m[k]?.dispose(); m.dispose(); }
    env.dispose();
  } catch (e) { console.warn('gun pictures failed:', e); }
  finally { renderer.dispose(); renderer.forceContextLoss(); }
}
/** All the pictures at once: { id: { view: data URL } }. */
export function renderGunImages(W = 720, H = 288, SS = 2) {
  const out = {}; for (const r of gunImageJob(W, H, SS)) out[r.id] = r.views; return out;
}
