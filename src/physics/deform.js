// The Vehicle Deformation System: how the crushed structure (structure.js) looks on the car. One field, "how far has the metal at this spot moved", is put together from
//   - the crash fields worked out in Blender for each model (a shell driven into a wall, struck in the flank): the shape of a crumpled nose, a bent bonnet, a stove-in door;
//   - how deep each strip of each face has really been crushed: a post leaves a notch, a corner blow takes the corner, a wall flattens the lot; past what Blender did, plain compression;
//   - the roof, pressed down where the car has lain on it.
// and the car's own meshes are bent by it, normals and all, once per change: nothing is added to a frame. Where the metal has been folded or dragged along a wall the paint is gone:
// that is a number per vertex, `scar`, which the car's shader turns into scratches, primer and bare steel (scarred()).
import * as THREE from 'three';
import { FRONT, REAR, LEFT, RIGHT } from './structure.js';
import { MARK_UNIFORMS, MARK_VERTEX, MARK_VERTEX_MAIN, MARK_METAL } from './marks.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
export const GRID = [20, 12, 52];
/** How deep the simulated crashes went on each face: a strip crushed this far shows the field at its full strength. */
const DEEP = [0.64, 0.58, 0.36, 0.36];

/** For a machine nobody has simulated: fields made from its size alone. The same layout as the simulated ones: 4 faces, each half and full. */
const made = new Map();
export function synthetic(spec, top = 1.6) {
  const key = `${spec.len}|${spec.wid}|${top}`; if (made.has(key)) return made.get(key);
  const [nx, ny, nz] = GRID, N = nx * ny * nz, lo = [-spec.wid / 2 - 0.05, 0.1, -spec.len / 2 - 0.1], hi = [spec.wid / 2 + 0.05, top, spec.len / 2 + 0.1], dents = [], hz = spec.len / 2, hx = spec.wid / 2;
  for (let f = 0; f < 4; f++) for (let step = 0; step < 2; step++) {
    const q = new Float32Array(N * 3), deep = DEEP[f] * (step ? 1 : 0.5), reach = f < 2 ? Math.min(1.7, spec.len * 0.3) : Math.min(0.95, spec.wid * 0.46);
    for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let l = 0; l < nx; l++, i++) {
      const x = lo[0] + ((hi[0] - lo[0]) * l) / (nx - 1), y = lo[1] + ((hi[1] - lo[1]) * j) / (ny - 1), z = lo[2] + ((hi[2] - lo[2]) * k) / (nz - 1), t = (y - lo[1]) / (hi[1] - lo[1]);
      const d = f === FRONT ? hz - z : f === REAR ? z + hz : f === LEFT ? hx - x : x + hx, s = clamp(1 - d / reach, 0, 1), into = deep * s * s, up = deep * 0.42 * Math.sin(Math.PI * clamp(d / reach, 0, 1)) * smooth((t - 0.35) * 2.5);
      if (f < 2) { q[2 * N + i] = f === FRONT ? -into : into; q[N + i] = up; q[i] = -x * 0.12 * s * deep; }
      else { const belt = 0.35 + 0.65 * Math.sin(Math.PI * clamp(t * 1.05, 0, 1)); q[i] = (f === LEFT ? -1 : 1) * into * belt; q[N + i] = -into * 0.12 * t; }
    }
    dents.push({ scale: 1, q });
  }
  const out = { lo, hi, dents, windows: {}, made: true }; made.set(key, out); return out;
}

/** The field for a car whose strips are crushed as `S` (a Structure), into `out`, 3 numbers a point. `data`: its model's { lo, hi, dents }. `cabin`: where its roof is. */
export function compose(data, lo, hi, S, out, cabin) {
  const [nx, ny, nz] = GRID, N = nx * ny * nz; out.fill(0); let any = false;
  for (let f = 0; f < 4; f++) {
    const F = S.faces[f], peak = F.peak(); if (peak < 0.004) continue; any = true;
    const half = data.dents[f * 2], full = data.dents[f * 2 + 1], ends = f < 2, m = ends ? nx : nz, A = new Float64Array(m), over = new Float64Array(m);
    for (let i = 0; i < m; i++) { const u = ends ? lo[0] + ((hi[0] - lo[0]) * i) / (nx - 1) : lo[2] + ((hi[2] - lo[2]) * i) / (nz - 1), c = F.at(u); A[i] = Math.min(1, c / DEEP[f]); over[i] = Math.max(0, c - DEEP[f]); }
    const z0 = F.H - (ends ? 2.3 : 0.95), s = f === FRONT || f === LEFT ? 1 : -1;
    for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let l = 0; l < nx; l++, i++) {
      const c = ends ? l : k, a = A[c]; if (a <= 0.002) continue;
      const kh = (a < 0.5 ? a * 2 : 2 - a * 2) * half.scale, kf = (a < 0.5 ? 0 : a * 2 - 1) * full.scale, o = i * 3;
      out[o] += half.q[i] * kh + full.q[i] * kf; out[o + 1] += half.q[N + i] * kh + full.q[N + i] * kf; out[o + 2] += half.q[2 * N + i] * kh + full.q[2 * N + i] * kf;
      if (over[c] > 0) { const at = ends ? lo[2] + ((hi[2] - lo[2]) * k) / (nz - 1) : lo[0] + ((hi[0] - lo[0]) * l) / (nx - 1), d = clamp((s * at - z0) / (F.H - z0), 0, 1); out[o + (ends ? 2 : 0)] -= s * over[c] * d * d; }
    }
  }
  // Only sheet that can bend does: the bonnet, the boot lid, the wings, the door skins and the valances. The passengers' cell, its pillars and its roof keep their shape whatever happens to the nose, the
  // tail or the flanks; so do the frame rails and the floor; and a flank gives only as deep as its skin and what is behind it.
  if (any) { const z0 = cabin.z0 - 0.3, z1 = cabin.z1 + 0.3, L = S.faces[LEFT].peak(), Q = S.faces[RIGHT].peak(), hx = S.faces[LEFT].H; for (let k = 0, i = 0; k < nz; k++) { const z = lo[2] + ((hi[2] - lo[2]) * k) / (nz - 1), cell = Math.min(smooth((z - z0) / 0.35), smooth((z1 - z) / 0.35)); for (let j = 0; j < ny; j++) { const y = lo[1] + ((hi[1] - lo[1]) * j) / (ny - 1), glass = 1 - smooth((y - cabin.belt + 0.1) / 0.14), rail = 0.25 + 0.75 * smooth((y - 0.24) / 0.2); for (let l = 0; l < nx; l++, i += 3) { const x = lo[0] + ((hi[0] - lo[0]) * l) / (nx - 1), skin = (x > 0 ? L : Q) > 0.004 ? glass * smooth((Math.abs(x) - hx + 0.5) / 0.3) : 0, w = rail * (1 - cell + cell * skin); out[i] *= w; out[i + 1] *= w * 0.8; out[i + 2] *= w; } } } }
  for (const f of S.faces) if (f.rubbed > 0) any = true;                       // (nothing bent, but the paint is marked)
  if (S.roofE > 0) { // pressed down from above, more towards the top, and the pillars lean away from the side that gave more
    any = true; const { z0, z1, belt, top, hx } = cabin, R = S.roof, lean = (R[2] + R[5] + R[8] + R[11] - R[0] - R[3] - R[6] - R[9]) * 0.06;
    for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let l = 0; l < nx; l++, i++) {
      const y = lo[1] + ((hi[1] - lo[1]) * j) / (ny - 1), t = clamp((y - belt) / (top - belt), 0, 1.05); if (t <= 0) continue;
      const x = lo[0] + ((hi[0] - lo[0]) * l) / (nx - 1), z = lo[2] + ((hi[2] - lo[2]) * k) / (nz - 1), u = clamp(((x + hx) / (2 * hx)) * 2, 0, 1.999), v = clamp(((z - z0) / (z1 - z0)) * 3, 0, 2.999), a = u | 0, b = v | 0, p = u - a, q = v - b;
      const h = (R[b * 3 + a] * (1 - p) + R[b * 3 + a + 1] * p) * (1 - q) + (R[b * 3 + a + 3] * (1 - p) + R[b * 3 + a + 4] * p) * q; out[i * 3 + 1] -= Math.min(h, (top - belt) * 0.85) * t; out[i * 3] += lean * t;
    }
  }
  return any;
}

// ---------------------------------------------------------------- bending
const S3 = new Float64Array(3), J = new Float64Array(9);
/** How far the spot has moved (S3), and how that changes along x, y and z (J: [d/dx of all three], [d/dy], [d/dz]). */
function look(B, x, y, z) {
  const { F, lo, k } = B, nx = GRID[0], ny = GRID[1], nz = GRID[2]; let u = (x - lo[0]) * k[0], v = (y - lo[1]) * k[1], w = (z - lo[2]) * k[2];
  u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u; v = v < 0 ? 0 : v > ny - 1.001 ? ny - 1.001 : v; w = w < 0 ? 0 : w > nz - 1.001 ? nz - 1.001 : w;
  const i = u | 0, j = v | 0, l = w | 0; u -= i; v -= j; w -= l; const a = (l * ny * nx + j * nx + i) * 3, dy = nx * 3, dz = ny * nx * 3; let any = 0;
  for (let c = 0; c < 3; c++) {
    const p = a + c, q = p + dz, a0 = F[p], a1 = F[p + 3], b0 = F[p + dy], b1 = F[p + dy + 3], c0 = F[q], c1 = F[q + 3], d0 = F[q + dy], d1 = F[q + dy + 3];
    const f0 = a0 + (a1 - a0) * u, f1 = b0 + (b1 - b0) * u, g0 = c0 + (c1 - c0) * u, g1 = d0 + (d1 - d0) * u, f = f0 + (f1 - f0) * v, g = g0 + (g1 - g0) * v;
    S3[c] = f + (g - f) * w; any += S3[c] < 0 ? -S3[c] : S3[c];
    J[c] = (((a1 - a0) * (1 - v) + (b1 - b0) * v) * (1 - w) + ((c1 - c0) * (1 - v) + (d1 - d0) * v) * w) * k[0]; J[3 + c] = ((f1 - f0) * (1 - w) + (g1 - g0) * w) * k[1]; J[6 + c] = (g - f) * k[2];
  }
  return any;
}
/** The field at a spot, for whatever is fixed to the car there: [x, y, z] moved. */
export function movedAt(B, x, y, z, out = [0, 0, 0]) { if (B.G) fold(B, x, y, z); else look(B, x, y, z); out[0] = S3[0]; out[1] = S3[1]; out[2] = S3[2]; return out; }

// Sheet steel does not flow. A panel stays as flat as it was until it buckles, and then it folds along lines, with the metal between them still flat. So the field is not followed point by
// point: it is read at the corners of large, uneven cells (about a hand and a half across), and between them the metal is carried along flat (each cell is six tetrahedra: inside one the movement is
// linear, so what was flat stays flat, and where two meet there is a sharp fold). Where the folds run is each car's own.
const COARSE = [8, 5, 19], TET = new Float64Array(12);
/** The cells for one car: where their edges are along each axis, and how far the metal has moved at each corner. */
export function folds(B, lo, hi, seed) {
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, [nx, ny, nz] = COARSE, cuts = (B.cuts ??= COARSE.map((n, a) => Float64Array.from({ length: n }, (_, i) => lo[a] + ((hi[a] - lo[a]) * (i + (i && i < n - 1 ? (rnd() - 0.5) * 0.55 : 0))) / (n - 1))));
  const G = B.G ?? new Float32Array(nx * ny * nz * 3); for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let l = 0; l < nx; l++, i += 3) { look(B, cuts[0][l], cuts[1][j], cuts[2][k]); G[i] = S3[0]; G[i + 1] = S3[1]; G[i + 2] = S3[2]; }
  B.G = G; return B;
}
/** How worn the paint is at u along a face, between its strips. */
const streak = (F, u) => { const x = clamp((u + F.half) / F.w - 0.5, 0, F.n - 1), i = Math.min(F.n - 2, x | 0), k = x - i; return 0.6 * Math.sqrt(F.rub[i] + (F.rub[i + 1] - F.rub[i]) * k); };
const cell = (c, v) => { let i = 0; const n = c.length - 2; while (i < n && v >= c[i + 1]) i++; return i; };
/** The movement at a spot (S3) and its slope (J), carried flat between folds. Returns how far it has moved, all told. */
function fold(B, x, y, z) {
  const { G, cuts } = B, [cx, cy, cz] = cuts, nx = COARSE[0], ny = COARSE[1], i = cell(cx, x), j = cell(cy, y), k = cell(cz, z), wx = 1 / (cx[i + 1] - cx[i]), wy = 1 / (cy[j + 1] - cy[j]), wz = 1 / (cz[k + 1] - cz[k]), u = clamp((x - cx[i]) * wx, 0, 1), v = clamp((y - cy[j]) * wy, 0, 1), w = clamp((z - cz[k]) * wz, 0, 1);
  const at = (k * ny * nx + j * nx + i) * 3, X = 3, Y = nx * 3, Z = ny * nx * 3; let p1, p2, a, b, c, first, second, third;             // from the cell's low corner along its three axes in the order of u, v, w: the tetrahedron the spot is in
  if (u >= v) { if (v >= w) { first = 0; second = 1; third = 2; } else if (u >= w) { first = 0; second = 2; third = 1; } else { first = 2; second = 0; third = 1; } } else if (w >= v) { first = 2; second = 1; third = 0; } else if (w >= u) { first = 1; second = 2; third = 0; } else { first = 1; second = 0; third = 2; }
  const step = [X, Y, Z], wide = [wx, wy, wz], T = [u, v, w]; p1 = at + step[first]; p2 = p1 + step[second]; const p3 = at + X + Y + Z; a = T[first]; b = T[second]; c = T[third]; let any = 0;
  for (let q = 0; q < 3; q++) { const o = G[at + q], d1 = G[p1 + q] - o, d2 = G[p2 + q] - G[p1 + q], d3 = G[p3 + q] - G[p2 + q], s = o + d1 * a + d2 * b + d3 * c; S3[q] = s; any += s < 0 ? -s : s; J[first * 3 + q] = d1 * wide[first]; J[second * 3 + q] = d2 * wide[second]; J[third * 3 + q] = d3 * wide[third]; }
  return any;
}
void TET;
/**
 * Bends the vertices P0 with normals N0 into P and N; `at`: where the piece's own frame starts on the car. `rigid`: for each vertex the number of the hard part it belongs to (a bumper, a lamp, the
 * grille), or -1: those are not bent but pushed as they are (`hard`, from stiff()). `scar`: gets how much of the paint is gone at each vertex (where `paint` says it is painted): cracked off along
 * the folds, and scraped off the flanks and the ends (S.faces[f].rub).
 */
export function bendInto(B, P0, N0, P, N, at, scar = null, paint = null, S = null, rigid = null, hard = null, most = 0.8) {
  const n = P0.length / 3, ax = at[0], ay = at[1], az = at[2], rubbed = S && S.faces.some((f) => f.rubbed > 0), HX = S ? S.faces[LEFT].H : 1, HZ = S ? S.faces[FRONT].H : 1;
  for (let i = 0, o = 0; i < n; i++, o += 3) {
    const x = P0[o] + ax, y = P0[o + 1] + ay, z = P0[o + 2] + az, a = N0[o], b = N0[o + 1], c = N0[o + 2]; let worn = 0;
    if (rigid && rigid[i] >= 0) { const h = hard[rigid[i]], R = h.R, dx = x - h.c[0], dy = y - h.c[1], dz = z - h.c[2]; P[o] = h.c[0] + h.d[0] + R[0] * dx + R[1] * dy + R[2] * dz - ax; P[o + 1] = h.c[1] + h.d[1] + R[3] * dx + R[4] * dy + R[5] * dz - ay; P[o + 2] = h.c[2] + h.d[2] + R[6] * dx + R[7] * dy + R[8] * dz - az; N[o] = R[0] * a + R[1] * b + R[2] * c; N[o + 1] = R[3] * a + R[4] * b + R[5] * c; N[o + 2] = R[6] * a + R[7] * b + R[8] * c; if (scar) { const e = Math.abs(z) / HZ; scar[i] = rubbed && e > 0.84 ? streak(S.faces[z > 0 ? FRONT : REAR], x) * 0.7 : 0; } continue; }   // (chrome is scuffed, not flaked)
    if (rubbed && paint && paint[i] && y > 0.32 && y < 1.12) {
      const s = Math.abs(x) / HX, e = Math.abs(z) / HZ; if (s > 0.8) { const F = S.faces[x > 0 ? LEFT : RIGHT]; worn = streak(F, z) * smooth((s - 0.8) / 0.1); }
      if (e > 0.84) { const F = S.faces[z > 0 ? FRONT : REAR]; worn = Math.max(worn, streak(F, x) * smooth((e - 0.84) / 0.1)); } }
    const m = fold(B, x, y, z);
    if (m < 0.002) { P[o] = P0[o]; P[o + 1] = P0[o + 1]; P[o + 2] = P0[o + 2]; N[o] = a; N[o + 1] = b; N[o + 2] = c; if (scar) scar[i] = worn; continue; }
    if (scar) { const strain = Math.abs(J[0]) + Math.abs(J[1]) + Math.abs(J[2]) + Math.abs(J[3]) + Math.abs(J[4]) + Math.abs(J[5]) + Math.abs(J[6]) + Math.abs(J[7]) + Math.abs(J[8]); scar[i] = paint && !paint[i] ? 0 : clamp(Math.max(worn, (strain - 0.04) * 1.1) + (strain > 0.06 ? worn * 0.2 : 0), 0, most); }
    const xx = 1 + J[0], xy = J[1], xz = J[2], yx = J[3], yy = 1 + J[4], yz = J[5], zx = J[6], zy = J[7], zz = 1 + J[8];
    P[o] = P0[o] + S3[0]; P[o + 1] = P0[o + 1] + S3[1]; P[o + 2] = P0[o + 2] + S3[2];
    // the normal turns with the metal round it (the cofactors of the movement's slope)
    const u = a * (yy * zz - yz * zy) + b * (zy * xz - zz * xy) + c * (xy * yz - xz * yy), v = a * (yz * zx - yx * zz) + b * (zz * xx - zx * xz) + c * (xz * yx - xx * yz), w = a * (yx * zy - yy * zx) + b * (zx * xy - zy * xx) + c * (xx * yy - xy * yx);
    const det = xx * (yy * zz - yz * zy) + xy * (yz * zx - yx * zz) + xz * (yx * zy - yy * zx), l = Math.sqrt(u * u + v * v + w * w) * (det < 0 ? -1 : 1);
    if (l > 1e-6 || l < -1e-6) { N[o] = u / l; N[o + 1] = v / l; N[o + 2] = w / l; } else { N[o] = a; N[o + 1] = b; N[o + 2] = c; }
  }
}
/**
 * The hard parts of a piece: everything of chrome or lamp glass, by what hangs together. A lamp or a badge is one; a bumper, which is long, is three, so that it can be bent once or twice but not
 * melted. Returns { rigid: the number for each vertex, or -1, parts: [{ c, lo, hi }] }.
 */
export function stiff(P0, kit, index, at) {
  const n = P0.length / 3, up = new Int32Array(n).map((_, i) => i), find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }, is = (i) => kit[i] === 3 || kit[i] === 5 || kit[i] === 6, spots = new Map();
  for (let i = 0; i < n; i++) if (is(i)) { const key = Math.round(P0[i * 3] * 400) + ',' + Math.round(P0[i * 3 + 1] * 400) + ',' + Math.round(P0[i * 3 + 2] * 400), j = spots.get(key); if (j === undefined) spots.set(key, i); else up[find(i)] = find(j); }
  for (let t = 0; t < index.length; t += 3) if (is(index[t])) { up[find(index[t + 1])] = find(index[t]); up[find(index[t + 2])] = find(index[t]); }
  const box = new Map(); for (let i = 0; i < n; i++) if (is(i)) { const r = find(i); let b = box.get(r); if (!b) box.set(r, (b = [9, 9, 9, -9, -9, -9])); for (let a = 0; a < 3; a++) { const v = P0[i * 3 + a] + at[a]; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; } }
  const rigid = new Int16Array(n).fill(-1), parts = [], ids = new Map(); for (let i = 0; i < n; i++) if (is(i)) { const r = find(i), b = box.get(r), long = b[5] - b[2] > 1.2 && b[3] - b[0] < 0.8; if (long) continue;            // (a strip of trim down the flank lies on the sheet, and folds with it)
    const wide = b[3] - b[0] > 1.1, x = P0[i * 3] + at[0], s = wide ? (x < b[0] + (b[3] - b[0]) * 0.3 ? 0 : x > b[3] - (b[3] - b[0]) * 0.3 ? 2 : 1) : 0, key = r * 4 + s; let id = ids.get(key); if (id === undefined) { id = parts.length; ids.set(key, id); const w = b[3] - b[0]; parts.push({ lo: [wide ? b[0] + [0, 0.3, 0.7][s] * w : b[0], b[1], b[2]], hi: [wide ? b[0] + [0.3, 0.7, 1][s] * w : b[3], b[4], b[5]] }); } rigid[i] = id; }
  for (const p of parts) p.c = p.lo.map((v, a) => (v + p.hi[a]) / 2); return { rigid, parts };
}
/** Where each hard part has been pushed to: moved as its middle is, and turned as far as its two ends are moved differently. */
export function push(B, parts) {
  const a = [0, 0, 0], b = [0, 0, 0], m = [0, 0, 0]; return parts.map(({ lo, hi, c }) => { fold(B, ...c); m[0] = S3[0]; m[1] = S3[1]; m[2] = S3[2]; const w = hi[0] - lo[0], h = hi[1] - lo[1]; let ry = 0, rz = 0, rx = 0;
    if (w > 0.12) { fold(B, lo[0], c[1], c[2]); a[1] = S3[1]; a[2] = S3[2]; fold(B, hi[0], c[1], c[2]); b[1] = S3[1]; b[2] = S3[2]; ry = -clamp(Math.atan2(b[2] - a[2], w), -0.7, 0.7); rz = clamp(Math.atan2(b[1] - a[1], w), -0.35, 0.35); m[1] = (a[1] + b[1]) / 2; m[2] = (a[2] + b[2]) / 2; }
    if (h > 0.08) { fold(B, c[0], lo[1], c[2]); const z0 = S3[2]; fold(B, c[0], hi[1], c[2]); rx = clamp(Math.atan2(S3[2] - z0, h), -0.4, 0.4); }
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), kz = Math.cos(rz), sz = Math.sin(rz); return { c, d: [m[0], m[1], m[2]], R: [cy * kz, sx * sy * kz - cx * sz, cx * sy * kz + sx * sz, cy * sz, sx * sy * sz + cx * kz, cx * sy * sz - sx * kz, -sy, sx * cy, cx * cy] }; });
}
/** The bending's own frame for a car: its field and where the grid lies on it. */
export const bender = (F, lo, hi) => ({ F, lo, k: GRID.map((n, a) => (n - 1) / (hi[a] - lo[a])) });

// ---------------------------------------------------------------- paint that has come off
const swap = (src, from, to) => { if (!src.includes(from)) throw new Error(`deform: "${from}" is not in this version's shader`); return src.replace(from, to); };
const NOISE = `
varying float vScar; varying vec3 vScarP;
float scarHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float scarNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(scarHash(i), scarHash(i + vec3(1, 0, 0)), f.x), mix(scarHash(i + vec3(0, 1, 0)), scarHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(scarHash(i + vec3(0, 0, 1)), scarHash(i + vec3(1, 0, 1)), f.x), mix(scarHash(i + vec3(0, 1, 1)), scarHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
`;
const done = new WeakSet();
/** Makes a car's material show `scar` and the marks of bullets and blows (marks.js): long scratches first, then flaking to primer, then bare steel with rust-brown edges. A car without the attribute reads as 0 and looks as it always did. */
export function scarred(m) {
  if (done.has(m)) return m; done.add(m);
  const was = m.onBeforeCompile, base = m.customProgramCacheKey();   // (asked for now: by default it is the text of onBeforeCompile, which is about to be the same for all)
  m.onBeforeCompile = function (s, r) {
    was?.call(this, s, r); Object.assign(s.uniforms, MARK_UNIFORMS);
    s.vertexShader = 'attribute float scar;\nvarying float vScar; varying vec3 vScarP;\n' + MARK_VERTEX + swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>\n  vScar = scar; vScarP = position;${MARK_VERTEX_MAIN}`);
    let f = s.fragmentShader;
    f = swap(f, '#include <normal_fragment_begin>', `float scarK = 0.0;
  if (vScar > 0.004) {
    vec3 sp = vScarP; float n1 = scarNoise(sp * vec3(9.0, 11.0, 9.0)) * 0.6 + scarNoise(sp * vec3(31.0, 37.0, 31.0)) * 0.4;
    float lines = scarNoise(vec3(sp.x * 7.0, sp.y * 150.0 + sp.x * 9.0, sp.z * 4.0)), s0 = clamp(vScar, 0.0, 1.0);
    float scratch = smoothstep(0.80 - 0.34 * s0, 0.86 - 0.34 * s0, lines) * smoothstep(0.0, 0.12, s0) * 0.85, flake = smoothstep(0.0, 0.05, s0 * 0.66 - 0.13 - n1 * 0.64);
    float edge = flake * (1.0 - smoothstep(0.03, 0.13, s0 * 0.66 - 0.13 - n1 * 0.64));
    vec3 steel = mix(vec3(0.10, 0.098, 0.095), vec3(0.23, 0.225, 0.215), n1), primer = vec3(0.10, 0.045, 0.03);
    scarK = max(scratch, flake);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(steel, primer, max(edge, max(0.3 * (1.0 - flake), 0.55 * smoothstep(0.45, 0.62, scarNoise(sp * 13.0 + 7.0))))), scarK);
    diffuseColor.rgb *= 1.0 - 0.28 * smoothstep(0.25, 1.0, s0) * (1.0 - scarK);
    roughnessFactor = mix(roughnessFactor, mix(0.5, 0.8, edge), scarK); metalnessFactor = mix(metalnessFactor, 0.55 * (1.0 - edge), scarK);
  }
  if (vHurt > 1.5) { // bullet holes, dents and cuts
    float mpx = max(1e-5, length(fwidth(vRest)) * 0.7);
    if (mpx < 0.05) { metalMarks(mpx);
      float grit = scarNoise(vRest * 90.0), chrome = smoothstep(0.55, 0.85, metalnessFactor);
      vec3 bare = mix(vec3(0.21, 0.205, 0.195), vec3(0.36, 0.35, 0.335), grit), under = vec3(0.085, 0.04, 0.028) * (0.7 + 0.6 * grit);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(bare, under, mkPrime * (1.0 - chrome)), mkBare * (1.0 - 0.6 * chrome)); roughnessFactor = mix(roughnessFactor, mix(0.42, 0.85, mkPrime), mkBare * (1.0 - 0.5 * chrome)); metalnessFactor = mix(metalnessFactor, 0.7 * (1.0 - mkPrime), mkBare * (1.0 - chrome));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022), mkDark * 0.85); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.86 + 0.012, mkDull); roughnessFactor = mix(roughnessFactor, 0.8, max(mkDark * 0.8, mkDull * 0.45));
      diffuseColor.rgb *= 1.0 - mkHole; roughnessFactor = mix(roughnessFactor, 1.0, mkHole); metalnessFactor *= 1.0 - mkHole; totalEmissiveRadiance *= 1.0 - mkHole;
    }
  }
  #include <normal_fragment_begin>
  if (vHurt > 1.5) { // the shape of them, in the light (and in the clear coat, which goes with the metal)
    vec3 mx = dFdx(-vViewPosition), my = dFdy(-vViewPosition), r1 = cross(my, normal), r2 = cross(normal, mx); float det = dot(mx, r1), hx = clamp(dot(mkSlope, dFdx(vRest)), -0.02, 0.02), hy = clamp(dot(mkSlope, dFdy(vRest)), -0.02, 0.02);
    normal = normalize(abs(det) * normal - sign(det) * (hx * r1 + hy * r2)); nonPerturbedNormal = normal;
  }
  if (vScar > 0.03) { // beaten metal: small dents and a crease or two, in the light only
    vec3 q = vScarP; float w = smoothstep(0.03, 0.5, vScar), h = (scarNoise(q * 7.0) * 0.011 + scarNoise(q * 17.0) * 0.0045) * w, c = abs(scarNoise(q * vec3(3.1, 5.3, 3.1) + 4.0) - 0.5); h -= (1.0 - smoothstep(0.0, 0.035, c)) * 0.004 * w;
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
  }`);
    f = swap(f, '#include <lights_fragment_begin>', `#ifdef USE_CLEARCOAT
  material.clearcoat *= (1.0 - scarK) * (1.0 - max(mkBare, mkHole)) * (1.0 - 0.7 * mkDark); material.clearcoatRoughness = mix(mix(material.clearcoatRoughness, 0.45, clamp(vScar * 1.6, 0.0, 0.8)), 0.6, 0.75 * mkDull);
  #endif
  #include <lights_fragment_begin>`);
    s.fragmentShader = NOISE + MARK_METAL + f;
  };
  m.customProgramCacheKey = () => base + '|scar'; return m;
}
