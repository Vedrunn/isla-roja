// Signed-distance modelling: shapes are built as smooth unions of simple solids (spheres, ellipsoids, round cones, boxes, lofts),
// then turned into a triangle mesh with "surface nets" (one vertex per cell the surface passes through, quads between them).
// Pure numbers and arrays, no three.js, so the whole thing also runs inside a web worker.
const sqrt = Math.sqrt, abs = Math.abs;

const SPHERE = 0, ELLIPSOID = 1, CONE = 2, BOX = 3, LOFT = 4;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
/** 0 at a, 1 at b, smooth in between (a may be larger than b). */
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function smin(a, b, k) {
  if (k <= 0) return a < b ? a : b;
  const h = k - abs(a - b);
  if (h <= 0) return a < b ? a : b;
  return (a < b ? a : b) - (h * h * 0.25) / k;
}
const smax = (a, b, k) => -smin(-a, -b, k);

/** An ordered list of solids; eval() is the signed distance (negative inside) to their smooth union, minus the carved ones. */
export class Field {
  constructor() { this.ops = []; this.grow = 0; this.offset = null; }
  /** Every added solid gets `t` metres thicker (used to make a garment out of the body shapes). */
  inflate(t) { this.grow = t; return this; }

  push(o, bx, by, bz, br, k, sub) { o.bx = bx; o.by = by; o.bz = bz; o.br = br; o.k = k; o.sub = !!sub; this.ops.push(o); return this; }
  sphere(x, y, z, r, k = 0.03, sub = false) { return this.push({ t: SPHERE, p: [x, y, z, r] }, x, y, z, r, k, sub); }
  ellipsoid(x, y, z, rx, ry, rz, k = 0.03, sub = false) { return this.push({ t: ELLIPSOID, p: [x, y, z, rx, ry, rz] }, x, y, z, Math.max(rx, ry, rz), k, sub); }
  /** A cone with rounded ends: radius r1 at a, r2 at b. */
  cone(ax, ay, az, bx, by, bz, r1, r2, k = 0.03, sub = false) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz, rr = r1 - r2;
    const o = { t: CONE, p: [ax, ay, az, dx, dy, dz, r1, r2, l2, rr, l2 - rr * rr, 1 / l2] };
    return this.push(o, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, sqrt(l2) / 2 + Math.max(r1, r2), k, sub);
  }
  box(x, y, z, hx, hy, hz, round = 0.005, k = 0.01, sub = false) {
    return this.push({ t: BOX, p: [x, y, z, hx, hy, hz, round] }, x, y, z, sqrt(hx * hx + hy * hy + hz * hz), k, sub);
  }
  /**
   * An elliptical column along y: nodes are [y, centre x, centre z, radius x, radius z], smoothly interpolated.
   * Used for the torso, the neck, skirts and the legs of trousers.
   */
  loft(nodes, k = 0.03, sub = false) {
    const y0 = nodes[0][0], y1 = nodes[nodes.length - 1][0], step = 0.002, n = Math.round((y1 - y0) / step) + 1, dense = new Float32Array(n * 4);
    const at = (i) => nodes[clamp(i, 0, nodes.length - 1)];
    let seg = 0, maxR = 0, maxC = 0;
    for (let s = 0; s < n; s++) {
      const y = y0 + s * step; while (seg < nodes.length - 2 && y > nodes[seg + 1][0]) seg++;
      const a = nodes[seg], b = nodes[seg + 1], t = clamp((y - a[0]) / (b[0] - a[0] || 1), 0, 1), p0 = at(seg - 1), p3 = at(seg + 2);
      for (let c = 0; c < 4; c++) { // Catmull-Rom through the nodes
        const m1 = (b[c + 1] - p0[c + 1]) * 0.5, m2 = (p3[c + 1] - a[c + 1]) * 0.5, t2 = t * t, t3 = t2 * t;
        dense[s * 4 + c] = (2 * t3 - 3 * t2 + 1) * a[c + 1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * b[c + 1] + (t3 - t2) * m2;
      }
      maxR = Math.max(maxR, dense[s * 4 + 2], dense[s * 4 + 3]); maxC = Math.max(maxC, abs(dense[s * 4]), abs(dense[s * 4 + 1]));
    }
    const o = { t: LOFT, p: [y0, y1, step, n], dense };
    return this.push(o, 0, (y0 + y1) / 2, 0, sqrt(((y1 - y0) / 2) ** 2 + (maxR + maxC) ** 2), k, sub);
  }

  eval(x, y, z) {
    const ops = this.ops, grow = this.grow;
    let acc = 1e9;
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i], k = o.k, sub = o.sub, g = sub ? 0 : grow;
      const dx0 = x - o.bx, dy0 = y - o.by, dz0 = z - o.bz;
      const lb = sqrt(dx0 * dx0 + dy0 * dy0 + dz0 * dz0) - o.br - g;
      if (sub ? lb > k - acc : lb > acc + k) continue;
      const p = o.p; let d;
      switch (o.t) {
        case SPHERE: { const dx = x - p[0], dy = y - p[1], dz = z - p[2]; d = sqrt(dx * dx + dy * dy + dz * dz) - p[3]; break; }
        case ELLIPSOID: {
          const dx = x - p[0], dy = y - p[1], dz = z - p[2], ex = dx / p[3], ey = dy / p[4], ez = dz / p[5];
          const k0 = sqrt(ex * ex + ey * ey + ez * ez), fx = ex / p[3], fy = ey / p[4], fz = ez / p[5], k1 = sqrt(fx * fx + fy * fy + fz * fz);
          d = k1 < 1e-9 ? -Math.min(p[3], p[4], p[5]) : (k0 * (k0 - 1)) / k1; break;
        }
        case CONE: {
          const pax = x - p[0], pay = y - p[1], paz = z - p[2], bax = p[3], bay = p[4], baz = p[5], r1 = p[6], r2 = p[7], l2 = p[8], rr = p[9], a2 = p[10], il2 = p[11];
          const yy = pax * bax + pay * bay + paz * baz, zz = yy - l2;
          const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy, x2 = qx * qx + qy * qy + qz * qz;
          const y2 = yy * yy * l2, z2 = zz * zz * l2, kk = (rr < 0 ? -1 : 1) * rr * rr * x2;
          if ((zz < 0 ? -1 : 1) * a2 * z2 > kk) d = sqrt(x2 + z2) * il2 - r2;
          else if ((yy < 0 ? -1 : 1) * a2 * y2 < kk) d = sqrt(x2 + y2) * il2 - r1;
          else d = (sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
          break;
        }
        case BOX: {
          const r = p[6], qx = abs(x - p[0]) - (p[3] - r), qy = abs(y - p[1]) - (p[4] - r), qz = abs(z - p[2]) - (p[5] - r);
          const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0, mz = qz > 0 ? qz : 0;
          d = sqrt(mx * mx + my * my + mz * mz) + Math.min(Math.max(qx, qy, qz), 0) - r; break;
        }
        default: { // LOFT
          const y0 = p[0], y1 = p[1], yc = y < y0 ? y0 : y > y1 ? y1 : y, f = (yc - y0) / p[2], i0 = Math.min(Math.floor(f), p[3] - 2), t = f - i0, dn = o.dense, a = i0 * 4;
          const cx = dn[a] + (dn[a + 4] - dn[a]) * t, cz = dn[a + 1] + (dn[a + 5] - dn[a + 1]) * t, rx = dn[a + 2] + (dn[a + 6] - dn[a + 2]) * t, rz = dn[a + 3] + (dn[a + 7] - dn[a + 3]) * t;
          const ex = (x - cx) / rx, ez = (z - cz) / rz, d2 = (sqrt(ex * ex + ez * ez) - 1) * (rx < rz ? rx : rz);
          const dyv = abs(y - (y0 + y1) / 2) - (y1 - y0) / 2, m2 = d2 > 0 ? d2 : 0, my = dyv > 0 ? dyv : 0;
          d = Math.min(Math.max(d2, dyv), 0) + sqrt(m2 * m2 + my * my);
        }
      }
      if (sub) acc = smax(acc, -d, k); else acc = smin(acc, d - g, k);
    }
    return this.offset ? acc - this.offset(x, y, z) : acc;
  }
}

/**
 * Turn the zero level of `f(x, y, z)` inside a box into a mesh. The box starts at (ox, oy, oz) and has nx*ny*nz cells of size h.
 * Only cells near the surface are sampled (a coarse pass finds them), so a whole person is a few hundred thousand samples.
 * Returns { pos: number[] (xyz), idx: number[] (triangles) }.
 */
export function surfaceNets(f, ox, oy, oz, nx, ny, nz, h) {
  const sx = nx + 1, sy = ny + 1, sz = nz + 1, stride = sx * sy, samples = new Float32Array(sx * sy * sz).fill(NaN);
  const sample = (i, j, k) => { const n = i + sx * j + stride * k, v = samples[n]; return v === v ? v : (samples[n] = f(ox + i * h, oy + j * h, oz + k * h)); };
  const cellVert = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [], C = 4, cnx = Math.ceil(nx / C), cny = Math.ceil(ny / C), cnz = Math.ceil(nz / C);
  const active = [], thresh = C * h * 1.05;
  for (let ck = 0; ck < cnz; ck++) for (let cj = 0; cj < cny; cj++) for (let ci = 0; ci < cnx; ci++) {
    const v = f(ox + (ci * C + C / 2) * h, oy + (cj * C + C / 2) * h, oz + (ck * C + C / 2) * h);
    if (abs(v) < thresh) active.push(ci, cj, ck);
  }
  const cs = new Float32Array(8), edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  // pass 1: a vertex in every cell the surface crosses, at the average of where it crosses the cell's edges
  for (let a = 0; a < active.length; a += 3) {
    const i0 = active[a] * C, j0 = active[a + 1] * C, k0 = active[a + 2] * C;
    for (let k = k0; k < Math.min(nz, k0 + C); k++) for (let j = j0; j < Math.min(ny, j0 + C); j++) for (let i = i0; i < Math.min(nx, i0 + C); i++) {
      let mask = 0;
      for (let n = 0; n < 8; n++) { const v = sample(i + (n & 1), j + ((n >> 1) & 1), k + ((n >> 2) & 1)); cs[n] = v; if (v < 0) mask |= 1 << n; }
      if (mask === 0 || mask === 255) continue;
      let vx = 0, vy = 0, vz = 0, c = 0;
      for (const [p, q] of edges) {
        const fp = cs[p], fq = cs[q]; if ((fp < 0) === (fq < 0)) continue;
        const t = fp / (fp - fq);
        vx += (p & 1) + ((q & 1) - (p & 1)) * t; vy += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t; vz += ((p >> 2) & 1) + (((q >> 2) & 1) - ((p >> 2) & 1)) * t; c++;
      }
      cellVert[i + nx * j + nx * ny * k] = pos.length / 3;
      pos.push(ox + (i + vx / c) * h, oy + (j + vy / c) * h, oz + (k + vz / c) * h);
    }
  }
  // pass 2: a quad round every lattice edge the surface crosses
  const cv = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : cellVert[i + nx * j + nx * ny * k]);
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, d, c, a, c, b); else idx.push(a, b, c, a, c, d); };
  for (let a = 0; a < active.length; a += 3) {
    const i0 = active[a] * C, j0 = active[a + 1] * C, k0 = active[a + 2] * C;
    for (let k = k0; k < Math.min(sz, k0 + C); k++) for (let j = j0; j < Math.min(sy, j0 + C); j++) for (let i = i0; i < Math.min(sx, i0 + C); i++) {
      const f0 = sample(i, j, k), in0 = f0 < 0;
      if (i < nx && j > 0 && k > 0 && j < sy && k < sz) { const f1 = sample(i + 1, j, k); if ((f1 < 0) !== in0) quad(cv(i, j - 1, k - 1), cv(i, j, k - 1), cv(i, j, k), cv(i, j - 1, k), !in0); }
      if (j < ny && i > 0 && k > 0) { const f1 = sample(i, j + 1, k); if ((f1 < 0) !== in0) quad(cv(i - 1, j, k - 1), cv(i - 1, j, k), cv(i, j, k), cv(i, j, k - 1), !in0); }
      if (k < nz && i > 0 && j > 0) { const f1 = sample(i, j, k + 1); if ((f1 < 0) !== in0) quad(cv(i - 1, j - 1, k), cv(i, j - 1, k), cv(i, j, k), cv(i - 1, j, k), !in0); }
    }
  }
  return { pos, idx };
}

/** Move a mesh vertex onto the surface and return its normal: one Newton step along the gradient (4 field samples). */
export function refine(f, x, y, z, eps, out) {
  const f0 = f(x, y, z), gx = f(x + eps, y, z) - f0, gy = f(x, y + eps, z) - f0, gz = f(x, y, z + eps) - f0;
  const l = sqrt(gx * gx + gy * gy + gz * gz) || 1;
  const nx = gx / l, ny = gy / l, nz = gz / l, s = f0 / (l / eps) * 0.9; // distance estimate = f0 / |grad|
  out[0] = x - nx * s; out[1] = y - ny * s; out[2] = z - nz * s; out[3] = nx; out[4] = ny; out[5] = nz;
}
