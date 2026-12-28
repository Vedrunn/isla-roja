// Where exactly a ray (a bullet, the line of a fist or a blade) meets a car: its own triangles, as bent as they are drawn, windows that are gone left out. The triangles of each shape are put in
// order of where they lie, 24 to a box, once for all the cars of the model; a shot looks at the boxes in its way (some thousandths of a millisecond) and at the few hundred triangles in them.
import * as THREE from 'three';

const PACK = 24, SORTED = new WeakMap();
/** The triangles of a shape in packs: { order: Uint32Array (which triangle of `I`), n }. `P`: positions, `I`: indices. */
function sorted(I, P) {
  let s = SORTED.get(I); if (s) return s; const n = I.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < I.length; i++) for (let a = 0; a < 3; a++) { const v = P[I[i] * 3 + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
  const k = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-3), code = new Float64Array(n), spread = (v) => { v &= 1023; v = (v | (v << 16)) & 0x30000ff; v = (v | (v << 8)) & 0x300f00f; v = (v | (v << 4)) & 0x30c30c3; return (v | (v << 2)) & 0x9249249; };
  for (let t = 0; t < n; t++) { const c = [0, 0, 0]; for (let a = 0; a < 3; a++) c[a] = Math.min(1023, Math.max(0, ((P[I[t * 3] * 3 + a] + P[I[t * 3 + 1] * 3 + a] + P[I[t * 3 + 2] * 3 + a]) / 3 - lo[a]) / k * 1023)) | 0; code[t] = (spread(c[0]) | (spread(c[1]) << 1) | (spread(c[2]) << 2)) * 131072 + t; }   // (their place along a curve that fills the space, and their number)
  code.sort(); const order = new Uint32Array(n); for (let t = 0; t < n; t++) order[t] = code[t] % 131072; s = { order, n: n < 131072 ? n : 0, boxes: null }; SORTED.set(I, s); return s;
}
/** The box round every pack, where the metal is now: [lo xyz, hi xyz] each. */
function boxes(s, I, P, out) {
  const m = Math.ceil(s.n / PACK), B = out?.length === m * 6 ? out : new Float32Array(m * 6);
  for (let b = 0, t = 0; b < m; b++) { let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (const e = Math.min(s.n, t + PACK); t < e; t++) { const q = s.order[t] * 3; for (let k = 0; k < 3; k++) { const o = I[q + k] * 3, x = P[o], y = P[o + 1], z = P[o + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; } } const o = b * 6; B[o] = x0; B[o + 1] = y0; B[o + 2] = z0; B[o + 3] = x1; B[o + 4] = y1; B[o + 5] = z1; }
  return B;
}
/** Gets a shape ready ahead of the first shot at it. */
export function sortShape(I, P) { const s = sorted(I, P); s.boxes ??= boxes(s, I, P); }

const H = { t: 0, tri: -1, u: 0, v: 0, back: false };
/**
 * The first triangle of a shape that the ray o + d t (in the shape's own frame) meets before `max`: H, or null. `bent`: P is not as it was made (then `keep` holds its boxes, { at, B }, worked out again when
 * `at` changes). `skip(t)`: triangles that are not there any more. `backs`: those seen from behind count too.
 */
export function rayShape(I, P, ox, oy, oz, dx, dy, dz, max, skip = null, bent = null, backs = false) {
  const s = sorted(I, P); let B; if (bent) { if (bent.boxAt !== bent.at) { bent.B = boxes(s, I, P, bent.B); bent.boxAt = bent.at; } B = bent.B; } else B = s.boxes ??= boxes(s, I, P);
  const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let best = max, tri = -1, bu = 0, bv = 0, back = false;
  for (let b = 0, o = 0; o < B.length; b++, o += 6) {
    let a = (B[o] - ox) * ix, c = (B[o + 3] - ox) * ix, t0 = a < c ? a : c, t1 = a < c ? c : a; a = (B[o + 1] - oy) * iy; c = (B[o + 4] - oy) * iy; if (a > c) { const q = a; a = c; c = q; } if (a > t0) t0 = a; if (c < t1) t1 = c;
    a = (B[o + 2] - oz) * iz; c = (B[o + 5] - oz) * iz; if (a > c) { const q = a; a = c; c = q; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1 || t1 < 0 || t0 > best) continue;
    for (let t = b * PACK, e = Math.min(s.n, t + PACK); t < e; t++) {
      const n = s.order[t], q = n * 3, i = I[q] * 3, j = I[q + 1] * 3, k = I[q + 2] * 3, ax = P[i], ay = P[i + 1], az = P[i + 2], e1x = P[j] - ax, e1y = P[j + 1] - ay, e1z = P[j + 2] - az, e2x = P[k] - ax, e2y = P[k + 1] - ay, e2z = P[k + 2] - az;
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (backs ? det > -1e-12 && det < 1e-12 : det < 1e-12) continue;
      const f = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az, u = (tx * px + ty * py + tz * pz) * f; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * f; if (v < 0 || u + v > 1) continue;
      const w = (e2x * qx + e2y * qy + e2z * qz) * f; if (w <= 1e-5 || w >= best || (skip && skip(n))) continue; best = w; tri = n; bu = u; bv = v; back = det < 0;
    }
  }
  if (tri < 0) return null; H.t = best; H.tri = tri; H.u = bu; H.v = bv; H.back = back; return H;
}

const INV = new THREE.Matrix4(), T = new THREE.Matrix4(), MR = new THREE.Matrix4(), MB = new THREE.Matrix4(), O = new THREE.Vector3(), D = new THREE.Vector3();
const at3 = (P, I, h, out) => { const q = h.tri * 3, i = I[q] * 3, j = I[q + 1] * 3, k = I[q + 2] * 3, w = 1 - h.u - h.v; for (let a = 0; a < 3; a++) out[a] = P[i + a] * w + P[j + a] * h.u + P[k + a] * h.v; return out; };
const face = (P, I, h, out) => { const q = h.tri * 3, i = I[q] * 3, j = I[q + 1] * 3, k = I[q + 2] * 3, ax = P[j] - P[i], ay = P[j + 1] - P[i + 1], az = P[j + 2] - P[i + 2], bx = P[k] - P[i], by = P[k + 1] - P[i + 1], bz = P[k + 2] - P[i + 2]; out[0] = ay * bz - az * by; out[1] = az * bx - ax * bz; out[2] = ax * by - ay * bx; const l = Math.hypot(...out) || 1; out[0] /= l; out[1] /= l; out[2] /= l; return out; };
const turn = (m, v) => { const e = m.elements, [x, y, z] = v, a = e[0] * x + e[4] * y + e[8] * z, b = e[1] * x + e[5] * y + e[9] * z, c = e[2] * x + e[6] * y + e[10] * z, l = Math.hypot(a, b, c) || 1; v[0] = a / l; v[1] = b / l; v[2] = c / l; return v; };
const move = (m, v) => { const e = m.elements, [x, y, z] = v; v[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; v[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; v[2] = e[2] * x + e[6] * y + e[10] * z + e[14]; return v; };

/**
 * What a ray meets on a car. `dmg`: its Damage (cardamage.js); `o`, `d`: the ray in the frame of the car's body, `max` its length (m).
 * Returns null, or { t, p, n: the spot and the metal's normal on the car as it was made, kit: the finish there, part: the panel or '' , piece, panes: [{ name, p, n, t }], glass: true if it ended in a lamp's glass,
 * back: it came through from inside, loose: the hanging panel it is on }. Windows do not stop it (`panes` are those it goes through on the way), unless `solid`.
 */
export function rayCar(dmg, o, d, max, solid = false) {
  const car = dmg.car, door = car.door, panes = [], out = { t: max, p: null, n: null, kit: 0, part: '', piece: null, panes, glass: false, back: false, loose: null }, swung = door && !door.off && Math.abs(door.pivot.rotation.y) > 0.004;
  const cast = (p, I, P, m, skip, bent, backs) => { INV.copy(m).invert(); O.set(o.x, o.y, o.z).applyMatrix4(INV); D.set(d.x, d.y, d.z).transformDirection(INV); const s = p.plain ? 1 : m.getMaxScaleOnAxis(); const h = rayShape(I, P, O.x, O.y, O.z, D.x, D.y, D.z, out.t / s, skip, bent, backs); if (h) h.t *= s; return h; };
  for (const p of dmg.pieces) {
    if (p.far || p.cab || p.bay || !p.mesh.parent || !p.full || (p.tag && dmg.state[p.tag]) || (p.door && door?.off)) continue; const P0 = p.P0 ??= dmg.floats(p.src.attributes.position), P = p.P?.array || P0, I = p.full;
    let m = p.m; if (p.door && swung) m = T.makeTranslation(door.pivot.position.x, door.pivot.position.y, door.pivot.position.z).multiply(MR.makeRotationY(door.pivot.rotation.y)).multiply(MB.makeTranslation(-door.pivot.position.x, -door.pivot.position.y, -door.pivot.position.z)).multiply(p.m);
    if (p.glass) {
      const who = dmg.panes(p); for (let from = 0; from < 3; from++) { // (it may go in by one window and out by another of the same mesh)
        const h = cast(p, I, P, m, (t) => who[t] && (dmg.gone.get(who[t]) === 'gone' || panes.some((q) => q.name === who[t])), p.P ? p : null, true); if (!h) break; const w = who[h.tri], q = { name: w, t: h.t, p: move(p.m, at3(P0, I, h, [0, 0, 0])), n: turn(p.m, face(P0, I, h, [0, 0, 0])), piece: p }; if (h.back) q.n = q.n.map((v) => -v);
        if (!w) { Object.assign(out, { t: h.t, p: q.p, n: q.n, kit: 4, part: '', piece: p, glass: true, back: h.back, loose: null }); break; } panes.push(q); if (solid) out.t = Math.min(out.t, h.t);
      }
      continue;
    }
    const gone = p.part && p.names ? p.names.map((n) => (n && (dmg.state[n] || 0) > 0 && n !== 'doorL' ? 1 : 0)) : null, any = gone?.includes(1), h = cast(p, I, P, m, any ? (t) => gone[p.part[t]] === 1 : null, p.P ? p : null, true); if (!h) continue;
    const kit = p.src.attributes.kit; Object.assign(out, { t: h.t, p: move(p.m, at3(P0, I, h, [0, 0, 0])), n: turn(p.m, face(P0, I, h, [0, 0, 0])), kit: kit ? kit.array[I[h.tri * 3]] : p.paint ? 0 : 2, part: p.door ? 'doorL' : p.tag || (p.part ? p.names[p.part[h.tri]] : ''), piece: p, glass: false, back: h.back, loose: null });
  }
  for (const l of dmg.loose.values()) for (const { mesh, p } of l.meshes) { // a panel that hangs open
    const g = mesh.geometry, R = g.attributes.rest; if (!R || l.off) continue; l.pivot.updateMatrix(); const h = cast(p, g.index.array, g.attributes.position.array, l.pivot.matrix, null, l.box ??= { at: -1 }, true); l.box.at = l.at ?? 0; if (!h) continue;
    Object.assign(out, { t: h.t, p: at3(R.array, g.index.array, h, [0, 0, 0]), n: face(R.array, g.index.array, h, [0, 0, 0]), kit: g.attributes.kit ? g.attributes.kit.array[g.index.array[h.tri * 3]] : 0, part: l.name, piece: p, glass: false, back: h.back, loose: l });
  }
  if (!out.p && !panes.length) return null;
  out.panes = panes.filter((q) => q.t < out.t + 1e-4).sort((a, b) => a.t - b.t); return out.p || out.panes.length ? out : null;
}
