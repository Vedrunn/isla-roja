// The money bag as it is seen: a waxed canvas duffel with a leather base, two webbing handles and a brass zip, shaped every time
// something about it changes. Its own frame: x along it, y up from what it stands on, z across.
//   fill  0..1  how full: it stands higher, its sides are pushed out by the corners of the bundles, its creases go
//   zip   0..1  how far the zip has been run open (from the x- end): the lips part and the money inside is seen
//   hang  0..1  lifted off the floor: the base rounds out and the cloth is drawn up to the handles
//   grip  a point (its own frame) both handles go to, the hand that holds it; null: they lie where they fall
// The rules of what is in it are heist.js's (MoneyBag); where it is and who carries it, moneybag.js's.
import * as THREE from 'three';
import { bagSkin, webbing } from './banktex.js';

export const BAG = { L: 0.62, W: 0.29, FLAT: 0.11, FULL: 0.31, STRAP: 0.13 };   // m: length, width, height empty and full, the handles' rise
const NU = 40, NV = 36, ZIP0 = -0.72, ZIP1 = 0.72, TEETH = 44, SEG = 28;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const pow = (v, e) => Math.sign(v) * Math.abs(v) ** e;
/** Smooth noise that is the same every time: the creases and the lumps of this one bag. */
const wob = (a, b) => Math.sin(a * 3.1 + b * 1.7 + 1.3) * 0.5 + Math.sin(a * 7.3 - b * 4.1 + 0.6) * 0.3 + Math.sin(a * 13.7 + b * 9.2) * 0.2;

export class BagMesh {
  /** `bundles`: (n) → an InstancedMesh of n bundles (bankprops.js), for what is seen inside. */
  constructor(bundles) {
    this.group = new THREE.Group(); this.group.name = 'money bag';
    const skin = bagSkin();
    const cloth = new THREE.MeshStandardMaterial({ map: skin.map, normalMap: skin.normalMap, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.86 });
    const lining = new THREE.MeshStandardMaterial({ color: 0x17140d, roughness: 1, side: THREE.BackSide });
    this.body = new THREE.Mesh(this.shell(), cloth); this.liner = new THREE.Mesh(this.shell(), lining);
    this.ends = [-1, 1].map(() => new THREE.Mesh(this.cap(), cloth));
    for (const m of [this.body, ...this.ends]) { m.castShadow = true; m.receiveShadow = true; }
    this.liner.receiveShadow = true;
    this.group.add(this.body, this.liner, ...this.ends);

    const web = new THREE.MeshStandardMaterial({ map: webbing(), roughness: 0.8, side: THREE.DoubleSide });
    this.straps = [1, -1].map((side) => { const m = new THREE.Mesh(this.ribbon(), web); m.userData.side = side; m.castShadow = true; m.frustumCulled = false; this.group.add(m); return m; });
    this.shoulder = new THREE.Mesh(this.ribbon(), web); this.shoulder.castShadow = true; this.shoulder.frustumCulled = false; this.shoulder.visible = false; this.core = new THREE.Vector3(); this.group.add(this.shoulder);
    const brass = new THREE.MeshStandardMaterial({ color: 0xb59445, roughness: 0.34, metalness: 0.85 });
    const tooth = new THREE.BoxGeometry(0.008, 0.006, 0.007);
    this.teeth = new THREE.InstancedMesh(tooth, brass, TEETH * 2); this.teeth.frustumCulled = false; this.group.add(this.teeth);
    this.pull = new THREE.Group();
    const slider = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.012, 0.018), brass), tab = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.004, 0.012), brass);
    tab.position.set(0.026, 0.002, 0); this.pull.add(slider, tab); this.group.add(this.pull);

    this.money = bundles(36); this.money.count = 0; this.money.frustumCulled = false; this.group.add(this.money);
    this.n = 0; this.was = '';
    this.state = { fill: 0, zip: 0, hang: 0 };
    this.grip = null; this.sag = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3(1, 1, 1); this._p = new THREE.Vector3();
    this.shape(0, 0, 0);
  }

  shell() {
    const g = new THREE.BufferGeometry(), n = (NU + 1) * (NV + 1), uv = new Float32Array(n * 2), idx = [];
    for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { const k = i * (NV + 1) + j; uv[k * 2] = i / NU; uv[k * 2 + 1] = j / NV; }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  }
  cap() {
    const g = new THREE.BufferGeometry(), uv = new Float32Array((NV + 2) * 2), idx = [];
    for (let j = 0; j <= NV; j++) { const a = (j / NV) * Math.PI * 2; uv[j * 2] = 0.16 + 0.07 * Math.cos(a); uv[j * 2 + 1] = 0.25 + 0.07 * Math.sin(a); }
    uv[(NV + 1) * 2] = 0.16; uv[(NV + 1) * 2 + 1] = 0.25;
    for (let j = 0; j < NV; j++) idx.push(NV + 1, j, j + 1);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NV + 2) * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  }
  ribbon() {
    const g = new THREE.BufferGeometry(), uv = new Float32Array((SEG + 1) * 4), idx = [];
    for (let i = 0; i <= SEG; i++) { uv.set([0, (i / SEG) * 4, 1, (i / SEG) * 4], i * 4); if (i < SEG) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 6), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  }

  /** How high its top stands at the middle (m). */
  height(fill = this.state.fill) { return BAG.FLAT + (BAG.FULL - BAG.FLAT) * Math.sqrt(clamp(fill)); }
  /** How far the zip's lips stand apart at u (-1..1) with the zip run to `zip`. */
  gap(u, zip) {
    if (u <= ZIP0 || u >= ZIP1 || zip <= 0) return 0;
    const at = ZIP0 + (ZIP1 - ZIP0) * zip;
    return 0.082 * smooth((at - u) / 0.45) * Math.sqrt(Math.max(0, 1 - (u / ZIP1) ** 2));
  }
  /** A point of the cloth: u along it (-1..1), t round it (0..1 from the top, by way of +z, the floor, -z, to the top), `k` shrinks it (the lining). */
  point(u, t, fill, zip, hang, k, out) {
    const a = t * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), end = 1 - 0.3 * Math.abs(u) ** 7;
    const slack = 1 - fill, top = this.height(fill) * (1 - 0.1 * Math.abs(u) ** 3) - slack * 0.035 * (1 - u * u) * (1 - hang * 0.6);
    const wide = (BAG.W / 2) * end * (1 + slack * 0.10 * (1 - hang) - hang * 0.05);
    // the cross section: flat on the floor, round when it hangs
    const low = ca < 0, ey = low ? 0.42 + 0.4 * hang : 0.82;
    let y = (top / 2) * (1 + pow(ca, ey) * end), z = wide * pow(sa, low ? 0.6 + 0.25 * hang : 0.75);
    let x = u * (BAG.L / 2) * (1 - 0.03 * (1 - Math.abs(sa)));
    // lifted: the cloth is drawn up to where the handles are sewn
    const at = (Math.abs(u) - 0.45) / 0.24;
    y += hang * 0.035 * Math.exp(-at * at) * Math.max(0, ca) * (0.4 + fill);
    y -= hang * 0.018 * (1 - u * u) * Math.max(0, ca);
    // creases when slack, the corners of the bundles when full
    const fold = slack * 0.011 * wob(u * 5.2, a * 2.3), lump = fill * 0.011 * Math.max(0, wob(u * 8.1, a * 5.2)), n = (fold + lump) * (1 - smooth((Math.abs(u) - 0.85) / 0.15));
    y += n * ca; z += n * sa;
    // the zip: the lips part and dip
    const gap = this.gap(u, zip);
    if (gap > 0) {
      const d = Math.min(t, 1 - t) * Math.PI * 2, w = smooth(1 - d / 1.15), side = t < 0.5 ? 1 : -1;
      z += side * gap * w; y -= gap * 0.55 * w * w;
    }
    return out.set(x * k, Math.max(0.002, (y - top / 2) * k + top / 2), z * k);
  }

  /** Shapes it (only when something has changed). */
  shape(fill, zip, hang) {
    const key = `${fill.toFixed(3)} ${zip.toFixed(3)} ${hang.toFixed(2)}`;
    Object.assign(this.state, { fill, zip, hang });
    if (key === this.was) return;
    this.was = key;
    const p = this._p;
    for (const [mesh, k] of [[this.body, 1], [this.liner, 0.955]]) {
      const P = mesh.geometry.attributes.position;
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) this.point((i / NU) * 2 - 1, j / NV, fill, zip, hang, k, p).toArray(P.array, (i * (NV + 1) + j) * 3);
      P.needsUpdate = true; mesh.geometry.computeVertexNormals(); mesh.geometry.computeBoundingSphere();
    }
    this.ends.forEach((mesh, e) => {
      const u = e ? 1 : -1, P = mesh.geometry.attributes.position;
      let cy = 0;
      for (let j = 0; j <= NV; j++) { this.point(u, j / NV, fill, zip, hang, 1, p).toArray(P.array, j * 3); cy += p.y; }
      P.array.set([(u * BAG.L) / 2 + u * 0.016, cy / (NV + 1), 0], (NV + 1) * 3);
      const ix = mesh.geometry.index.array;   // (each end faces out)
      for (let j = 0; j < NV; j++) ix.set(u > 0 ? [NV + 1, j, j + 1] : [NV + 1, j + 1, j], j * 3);
      mesh.geometry.index.needsUpdate = true; P.needsUpdate = true; mesh.geometry.computeVertexNormals(); mesh.geometry.computeBoundingSphere();
    });
    // the zip's teeth on the two lips, and its slider where it has got to
    const at = ZIP0 + (ZIP1 - ZIP0) * zip;
    for (let i = 0; i < TEETH; i++) {
      const u = ZIP0 + ((ZIP1 - ZIP0) * (i + 0.5)) / TEETH;
      for (const side of [0, 1]) {
        this.point(u, side ? 0.997 : 0.003, fill, zip, hang, 1, p); p.y += 0.004;
        if (this.gap(u, zip) < 0.004) p.z += (side ? -1 : 1) * 0.003;
        this.teeth.setMatrixAt(i * 2 + side, this._m.compose(p, this._q.identity(), this._s));
      }
    }
    this.teeth.instanceMatrix.needsUpdate = true;
    this.point(at, 0, fill, 0, hang, 1, p); this.pull.position.set(p.x, p.y + 0.008, 0);
    this.lay(this.n);
  }
  /** Where the zip's slider is (its own frame). */
  zipAt(zip, out) { const u = ZIP0 + (ZIP1 - ZIP0) * zip; this.point(u, 0, this.state.fill, 0, this.state.hang, 1, out); out.y += 0.012; return out; }
  /** The mouth, where a hand puts money in. */
  mouth(out) { return out.set(0, this.height() - 0.02, 0); }

  /** What is seen inside: `n` bundles in the bag, the last ones on top. */
  lay(n) {
    this.n = n;
    const top = this.height() - 0.045, shown = Math.min(n, this.money.instanceMatrix.count);
    for (let i = 0; i < shown; i++) {
      // the newest on top, in a loose heap: whichever way they fell
      const age = shown - 1 - i, row = Math.floor(age / 6), col = age % 6, r = (k) => wob(i * 1.7 + k, k * 2.3);
      const x = ((col % 3) - 1) * 0.14 + r(1) * 0.03, z = (col < 3 ? -0.045 : 0.045) + r(2) * 0.02;
      const y = Math.max(0.02, top - row * 0.033 - Math.abs(x) * 0.15 + r(3) * 0.008);
      this._e.set(r(4) * 0.28, r(5) * 0.7, r(6) * 0.25);
      this.money.setMatrixAt(i, this._m.compose(this._p.set(x, y, z), this._q.setFromEuler(this._e), this._s));
    }
    this.money.count = this.state.zip > 0.02 ? shown : 0;
    this.money.instanceMatrix.needsUpdate = true;
  }

  /** The shoulder strap, along `points` (its own frame): he has it clipped on only when the bag is on his back. */
  sling(points) {
    const mesh = this.shoulder; mesh.visible = !!points; if (!points) return;
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal'), P = mesh.geometry.attributes.position;
    const q = new THREE.Vector3(), tan = new THREE.Vector3(), across = new THREE.Vector3(), in_ = new THREE.Vector3();
    for (let i = 0; i <= SEG; i++) {
      curve.getPoint(i / SEG, q); curve.getTangent(i / SEG, tan);
      // flat against him: across the way it runs, and across the way out from the middle of him (`this.core`)
      across.crossVectors(tan, in_.copy(q).sub(this.core)).normalize().multiplyScalar(0.024);
      P.array.set([q.x + across.x, q.y + across.y, q.z + across.z, q.x - across.x, q.y - across.y, q.z - across.z], i * 6);
    }
    P.needsUpdate = true; mesh.geometry.computeVertexNormals(); mesh.geometry.computeBoundingSphere();
  }

  /**
   * The two handles. `grip` (its own frame, or null): where the hand holds them. Without it they lie over the sides, `lift` of the way
   * still standing (they flop down when let go).
   */
  handles(grip, lift = 0) {
    const H = this.height(), { fill, hang } = this.state, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), g = new THREE.Vector3(), p = new THREE.Vector3(), prev = new THREE.Vector3(), across = new THREE.Vector3(), tan = new THREE.Vector3();
    for (const mesh of this.straps) {
      const side = mesh.userData.side, t = side > 0 ? 0.11 : 0.89;
      this.point(-0.42, t, fill, 0, hang, 1.015, a); this.point(0.42, t, fill, 0, hang, 1.015, b);
      // the handle's top: in the hand; or standing for a moment; or fallen over the side
      const rest = c.set(0, H * 0.55 + 0.02, side * (BAG.W / 2 + 0.035)), up = g.set(0, H + BAG.STRAP, side * 0.05).lerp(rest, 1 - lift);
      const top = grip ? p.set(grip.x + 0.0, grip.y, grip.z + side * 0.008) : p.copy(up);
      const T = top.clone();
      const curve = new THREE.CatmullRomCurve3([
        a.clone(), a.clone().lerp(T, 0.45).add(new THREE.Vector3(-0.015, grip ? 0.005 : 0.03 * lift, side * 0.012)),
        T.clone().add(new THREE.Vector3(-0.045, 0, 0)), T.clone().add(new THREE.Vector3(0.045, 0, 0)),
        b.clone().lerp(T, 0.45).add(new THREE.Vector3(0.015, grip ? 0.005 : 0.03 * lift, side * 0.012)), b.clone(),
      ], false, 'centripetal');
      const P = mesh.geometry.attributes.position;
      for (let i = 0; i <= SEG; i++) {
        const q = curve.getPoint(i / SEG, new THREE.Vector3());
        curve.getTangent(i / SEG, tan);
        across.set(0, 0, 1).cross(tan).normalize(); if (!(across.lengthSq() > 0.5)) across.set(1, 0, 0);
        across.crossVectors(tan, across).normalize().multiplyScalar(0.017);
        P.array.set([q.x + across.x, q.y + across.y, q.z + across.z, q.x - across.x, q.y - across.y, q.z - across.z], i * 6);
        prev.copy(q);
      }
      P.needsUpdate = true; mesh.geometry.computeVertexNormals();
    }
  }
}
