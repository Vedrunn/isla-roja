// What a person wears and looks like: the skin (with its face painted on), eyes, hair, clothes, shoes and hats, as signed-distance parts for
// person.js to mesh. A part is { name, F (distance function), order (inner layers first), box (where it can be), shade, legPull, bone, hides }.
import { Field, clamp, mix, smooth } from './sdf.js';
import { torso, arms, legs, foot, rgb, noise3 } from './anatomy.js';
import { B } from './rig.js';

/** Surface patterns the shader understands (vertex attribute `pat`.x). */
export const PAT = { none: 0, stripeV: 1, stripeH: 2, plaid: 3, pinstripe: 4, dots: 5, tropical: 6, camo: 7, denim: 8, knit: 9, leather: 10, tweed: 11, pleats: 12, hair: 13, straw: 14, skin: 15, felt: 16, cotton: 17 };

const BASE = { skin: '#c08a62', hair: '#2b1b12', style: 'short', eyes: '#4a3220', shirt: '#f2efe6', pants: '#3a3a40', belt: '#2a1c14', shoes: '#241a14', sleeves: 'short' };

const fn = (f) => (x, y, z) => f.eval(x, y, z);
// Cut edges are rounded off as wide as the mesh cells (set per level of detail in dress()) so hems come out smooth instead of frayed.
let CUT = 0.006;
const cutBelow = (f, y, k = CUT) => f.box(0, y - 1, 0, 2, 1, 2, 0, k, true);
const cutAbove = (f, y, k = CUT) => f.box(0, y + 1, 0, 2, 1, 2, 0, k, true);
/** Remove everything farther than `ax` from the middle between heights y0 and y1 (the ends of sleeves). */
const cutOutside = (f, ax, y0, y1) => { for (const s of [1, -1]) f.box(s * (ax + 1), (y0 + y1) / 2, 0, 1, (y1 - y0) / 2, 2, 0, CUT, true); };
const FULL = [-0.5, -0.05, -0.32, 0.5, 1.6, 0.32];
const HEAD_BOX = [-0.26, 1.45, -0.28, 0.26, 2.0, 0.28];

const AOK = (ao) => 0.4 + 0.6 * ao;
const put = (S, r, g, b, c2, s, p) => { S.c[0] = r; S.c[1] = g; S.c[2] = b; S.c2[0] = c2[0]; S.c2[1] = c2[1]; S.c2[2] = c2[2]; S.s[0] = s[0]; S.s[1] = s[1]; S.s[2] = s[2]; S.s[3] = s[3]; S.p[0] = p[0]; S.p[1] = p[1]; S.p[2] = p[2]; S.p[3] = p[3]; };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

/** A flat-coloured, patterned part. `zones(x, y, z, nx, ny, nz)` may return a different colour for a place on it. */
function plainShade(c1, c2, surf, pat, zones) {
  const a = rgb(c1), b = rgb(c2 || c1);
  return (x, y, z, nx, ny, nz, ao, S) => {
    const k = AOK(ao); let col = a, sf = surf;
    if (zones) { const zn = zones(x, y, z, nx, ny, nz); if (zn) { col = zn.c ? rgb(zn.c) : col; if (zn.k) col = mul(col, zn.k); if (zn.s) sf = [zn.s[0], zn.s[1], zn.s[2] ?? sf[2], sf[3]]; } }
    put(S, col[0] * k, col[1] * k, col[2] * k, [b[0] * k, b[1] * k, b[2] * k], sf, pat);
  };
}

// ---------------------------------------------------------------- skin and face
function skinShade(L, P, hairMask) {
  const skin = rgb(L.skin), hair = rgb(L.hair), F = P.F;
  const lip = F ? mixc(skin, rgb('#a8434c'), 0.6) : mixc(skin, rgb('#7a3b36'), 0.42), shadow = mixc(skin, rgb('#5a3f4e'), 0.35), flush = mixc(skin, rgb('#b8524e'), 0.5);
  const nail = mixc(skin, rgb('#f0c8b8'), 0.55), pelt = mixc(skin, hair, 0.5), beard = L.beard === 'stubble' ? 0.42 : L.beard === 'shadow' ? 0.22 : 0;
  const brow = mixc(skin, mul(hair, 0.85), 1), freckles = L.freckles || 0, surf = [0.56, 0.5, 0, 1], pat = [PAT.skin, 0, 0, 0];
  return (x, y, z, nx, ny, nz, ao, S) => {
    let c = skin; const ax = Math.abs(x), m = noise3(x * 16 + 3.1, y * 16, z * 16) - 0.5;
    if (y > 1.515) {
      const front = smooth(0.05, 0.068, z);
      if (hairMask) { const hm = hairMask(x, y, z); if (hm > 0.01) c = mixc(c, mul(hair, 0.75), hm * 0.85); }
      // lips
      const lm = smooth(0.0275, 0.0215, ax) * smooth(1.5715, 1.5765, y) * smooth(1.6035, 1.5985, y) * front;
      if (lm > 0) c = mixc(c, lip, lm * 0.92);
      // eyebrows
      const by = 1.6925 + 0.006 * smooth(0.01, 0.045, ax) - 0.004 * smooth(0.045, 0.06, ax), th = (F ? 0.0027 : 0.0046) * (1 - smooth(0.04, 0.058, ax) * 0.7);
      const bm = smooth(th, th * 0.45, Math.abs(y - by)) * smooth(0.006, 0.014, ax) * smooth(0.06, 0.05, ax) * front * (0.75 + 0.25 * noise3(x * 300, y * 300, z * 300));
      if (bm > 0) c = mixc(c, brow, bm * (F ? 0.75 : 0.92));
      // under the eyes and round the eyelids, cheeks and nose
      const ex = ax - 0.0315, ey = (y - 1.667) * 1.5, ed = Math.sqrt(ex * ex + ey * ey);
      c = mixc(c, shadow, smooth(0.031, 0.015, ed) * front * (y < 1.667 ? 0.16 : 0.1));
      const cx = ax - 0.047, cy = y - 1.625, cd = Math.sqrt(cx * cx + cy * cy * 1.3);
      c = mixc(c, flush, smooth(0.03, 0.006, cd) * front * (F ? 0.26 : 0.16));
      c = mixc(c, flush, smooth(0.016, 0.003, Math.hypot(x, y - 1.621) * 1.0) * smooth(0.09, 0.105, z) * 0.22);
      if (z < 0.01 && ax > 0.065 && y > 1.6 && y < 1.69) c = mixc(c, flush, 0.18); // ears
      // facial hair: stubble on the lower face and moustache above the lip
      if (!F) {
        const area = smooth(1.608, 1.598, y) * smooth(1.534, 1.546, y) * smooth(0.064, 0.054, ax) * (1 - lm) + smooth(1.534, 1.4, y) * 0 + smooth(1.5, 1.52, y) * 0;
        const n = noise3(x * 320, y * 320, z * 320), a = (beard * area + (L.moustache ? 0.78 * smooth(0.034, 0.026, ax) * smooth(1.5975, 1.6035, y) * smooth(1.6155, 1.609, y) * front : 0)) * (0.55 + 0.45 * n);
        if (a > 0) c = mixc(c, mul(hair, 0.8), Math.min(0.95, a));
        if (beard > 0 && y < 1.55 && y > 1.43) c = mixc(c, mul(hair, 0.8), beard * 0.4 * smooth(1.43, 1.5, y) * (0.5 + 0.5 * noise3(x * 320, y * 320, z * 320)));
      }
      if (freckles > 0) { const n = noise3(x * 420, y * 420, z * 420); if (n > 0.78 && y > 1.6 && y < 1.69 && front > 0) c = mixc(c, mul(skin, 0.7), freckles * 0.7); }
    } else if (!F || y < 1.3) {
      // hands: nails on the backs of the fingertips
      if (ax > 0.225 && y < 0.78 && y > 0.74 && nx * (x > 0 ? 1 : -1) > 0.35) c = mixc(c, nail, 0.75);
      // hair on the forearms, shins and chest
      if (!F) {
        const hairy = (ax > 0.2 && y > 0.93 && y < 1.2) || (ax < 0.16 && y > 0.1 && y < 0.58) || (ax < 0.12 && y > 1.2 && y < 1.4 && z > 0.05);
        if (hairy && noise3(x * 200, y * 200, z * 200) > 0.45) c = mixc(c, pelt, (L.hairy ?? 0.25));
      }
    }
    const k = 1 + m * 0.07, ak = 0.5 + 0.5 * ao;
    put(S, c[0] * k * ak, c[1] * k * (0.78 + 0.22 * ao) * ak, c[2] * k * (0.72 + 0.28 * ao) * ak, c, surf, pat);
  };
}

/** Eyeballs as little polygon spheres: pupil, iris and white are painted by ring. */
function eyeMeshes(L, bodyEyes) {
  const iris = rgb(L.eyes), dark = mul(iris, 0.45), white = rgb('#e9e4da'), pupil = rgb('#050403');
  return (out, q, S) => {
    const seg = q.eye, bi = [B.Head, 0, 0, 0], bw = [1, 0, 0, 0];
    S.c2 = [0, 0, 0]; S.p = [0, 0, 0, 0];
    // rings from the front pole: [angle, colour, joinsPrevious]
    const rings = [[0, pupil, 1], [0.12, pupil, 1], [0.2, pupil, 1], [0.2, mixc(iris, dark, 0.55), 1], [0.35, iris, 1], [0.5, dark, 1], [0.5, white, 0], [0.8, white, 1], [1.4, mul(white, 0.88), 1], [2.2, mul(white, 0.7), 1], [3.14159, mul(white, 0.6), 1]];
    for (const [cx, cy, cz, r] of bodyEyes) {
      const rows = [];
      for (const [theta, col] of rings) {
        const row = [];
        if (theta === 0) { S.c = col.slice(); S.s = [0.1, 0, 0, 0]; row.push(out.vertex(cx, cy, cz + r, 0, 0, 1, S, bi, bw)); rows.push(row); continue; }
        for (let k = 0; k < seg; k++) {
          const a = (k / seg) * Math.PI * 2, nx = Math.sin(theta) * Math.cos(a), ny = Math.sin(theta) * Math.sin(a), nz = Math.cos(theta);
          S.c = col.slice(); S.s = [0.08, 0, 0, 0];
          row.push(out.vertex(cx + nx * r, cy + ny * r, cz + nz * r, nx, ny, nz, S, bi, bw));
        }
        rows.push(row);
      }
      for (let i = 0; i + 1 < rows.length; i++) {
        if (!rings[i + 1][2]) continue;
        const A = rows[i], C = rows[i + 1];
        for (let k = 0; k < seg; k++) {
          const k1 = (k + 1) % seg;
          if (A.length === 1) out.idx.push(A[0], C[k], C[k1]);
          else out.idx.push(A[k], C[k], C[k1], A[k], C[k1], A[k1]);
        }
      }
      // the last ring's pole at the back is left open: hidden inside the head
    }
  };
}

// ---------------------------------------------------------------- hair
// Hair is the head grown outwards by a thickness that fades to nothing along the hairline and round the ears, so there is no cut wall:
// where it is thin the scalp shows, painted towards the hair colour. Long styles add masses of hair on top of that.
const HAIR = {
  crop: { t: 0.005, fringe: 1.714, side: 1.688, nape: 1.668 },
  short: { t: 0.011, fringe: 1.722, side: 1.674, nape: 1.646 },
  slick: { t: 0.014, fringe: 1.73, side: 1.662, nape: 1.62, top: 1.25 },
  curls: { t: 0.026, fringe: 1.724, side: 1.672, nape: 1.64 },
  afro: { t: 0.012, fringe: 1.735, side: 1.7, nape: 1.66 },
  bun: { t: 0.011, fringe: 1.722, side: 1.674, nape: 1.646 },
  bob: { t: 0.016, fringe: 1.712, side: 1.58, nape: 1.54 },
  long: { t: 0.014, fringe: 1.712, side: 1.5, nape: 1.5 },
  bald: { t: 0.004, fringe: 1.7, side: 1.66, nape: 1.64, ring: true },
};
function hairMask(H, x, y, z) {
  const phi = Math.atan2(x, z + 0.012), a = phi < 0 ? -phi : phi;
  let Y = mix(H.fringe, H.side, smooth(0.55, 1.15, a)); Y = mix(Y, H.nape, smooth(1.9, 2.6, a));
  Y += (noise3(x * 55, 0.5, z * 55) - 0.5) * 0.009;
  const ax = x < 0 ? -x : x, ear = H.side > 1.6 ? smooth(0.026, 0.05, Math.hypot(ax - 0.077, (y - 1.655) * 0.8, (z + 0.004) * 0.85)) : 1;
  if (H.ring) return smooth(H.nape - 0.012, H.nape + 0.008, y) * (1 - smooth(1.675, 1.695, y)) * smooth(1.3, 1.9, a) * ear;
  return smooth(Y - 0.014, Y + 0.006, y) * ear;
}

function hairPart(P, L, body) {
  const style = L.style, H = HAIR[style] || HAIR.short, w = P.face.width;
  if (style === 'bald' && L.hair === 'none') return null;
  const mass = new Field();
  const faceCut = (y, r = 0.095) => mass.ellipsoid(0, y, 0.145, 0.092, r, 0.095, 0.015, true);
  let hasMass = true;
  switch (style) {
    case 'slick': mass.ellipsoid(0, 1.665, -0.082, 0.07, 0.05, 0.04, 0.02); break;
    case 'afro': mass.ellipsoid(0, 1.718, -0.016, 0.0775 * w + 0.062, 0.088 + 0.055, 0.0975 + 0.058, 0.04); faceCut(1.64); break;
    case 'bun': mass.sphere(0, 1.742, -0.112, 0.043, 0.03); break;
    case 'bob': mass.ellipsoid(0, 1.62, -0.025, 0.1 * w, 0.085, 0.108, 0.035); faceCut(1.62, 0.1); cutBelow(mass, 1.545); break;
    case 'long':
      mass.loft([[1.3, 0, -0.082, 0.075, 0.045], [1.42, 0, -0.078, 0.092, 0.058], [1.55, 0, -0.065, 0.1, 0.075], [1.64, 0, -0.04, 0.095, 0.1]], 0.04);
      for (const s of [1, -1]) mass.ellipsoid(s * 0.083, 1.55, -0.03, 0.02, 0.115, 0.065, 0.03);
      faceCut(1.6, 0.1); cutBelow(mass, 1.285); break;
    default: hasMass = false;
  }
  const profile = (y) => 0.6 + 0.4 * smooth(1.69, 1.77, y);
  const off = (x, y, z) => { const m = hairMask(H, x, y, z); return H.t * profile(y) * (H.top && y > 1.72 ? H.top : 1) * m - 0.006 * (1 - m); };
  const yMin = style === 'long' ? 1.28 : style === 'bob' ? 1.53 : 1.575;   // the head's hair stops at the neck: it must not cover the body
  const F = (x, y, z) => {
    let d = y < yMin - 0.03 ? yMin - y : Math.max(body.eval(x, y, z) - off(x, y, z), yMin - y);
    if (hasMass) d = Math.min(d, mass.eval(x, y, z));
    return d;
  };
  // What hair carves out of the layers under it. Outside the hairline it must carve (almost) nothing: a 5 mm skin shell cannot be
  // meshed at the coarser levels and shows as holes. So the carving solid is lifted deep inside the body there.
  const Fc = (x, y, z) => {
    const m = hairMask(H, x, y, z), lift = 0.07 * (1 - smooth(0.0, 0.6, m));
    let d = y < yMin - 0.03 ? yMin - y : Math.max(body.eval(x, y, z) - H.t * profile(y) * m + lift, yMin - y);
    if (hasMass) d = Math.min(d, mass.eval(x, y, z));
    return d;
  };
  const hair = rgb(L.hair), gray = L.gray || 0, light = rgb('#d4d0c8'), surf = [0.45, 0.6, 0, 0], pat = [PAT.hair, 0, 0, 0];
  return {
    name: 'hair', F, Fc, order: 3, box: style === 'afro' ? [-0.3, 1.5, -0.3, 0.3, 2.0, 0.3] : style === 'long' ? [-0.26, 1.27, -0.28, 0.26, 2.0, 0.28] : HEAD_BOX, bone: -1, cell: 0.007,
    keep: (x, y, z) => hairMask(H, x, y, z) > 0.04 || (hasMass && mass.eval(x, y, z) < 0.01),
    mask: (x, y, z) => hairMask(H, x, y, z),
    shade: (x, y, z, nx, ny, nz, ao, S) => {
      const s = noise3(x * 150, y * 40, z * 150), g = gray > 0 && noise3(x * 55, y * 55, z * 55) < gray;
      const c = g ? light : hair, k = (0.78 + 0.4 * s) * (0.35 + 0.65 * ao);
      put(S, c[0] * k, c[1] * k, c[2] * k, hair, surf, pat);
    },
  };
}

// ---------------------------------------------------------------- clothes
// A garment is a solid grown out of the body shapes. Its edges (hems, necklines, sleeve ends) are not cut into the mesh: the mesh is
// made a little longer than the garment, and a per-vertex `clip` value (positive = cut away) lets the shader trim it exactly at the
// edge, pixel-sharp at any distance. `exact` (the true shape) is what other parts are carved against.
let MARGIN = 0.02;
function garment(thick) {
  const exact = new Field().inflate(thick), ext = new Field().inflate(thick), pull = new Field().inflate(thick), clips = [];
  const g = {
    exact, ext, pull,
    add(fn) { fn(exact); fn(ext); fn(pull); return g; },
    below(y) { exact.box(0, y - 1, 0, 2, 1, 2, 0, 0.002, true); ext.box(0, y - MARGIN - 1, 0, 2, 1, 2, 0, CUT, true); pull.box(0, y + MARGIN - 1, 0, 2, 1, 2, 0, CUT, true); clips.push((x, yy) => y - yy); return g; },
    above(y) { exact.box(0, y + 1, 0, 2, 1, 2, 0, 0.002, true); ext.box(0, y + MARGIN + 1, 0, 2, 1, 2, 0, CUT, true); pull.box(0, y - MARGIN + 1, 0, 2, 1, 2, 0, CUT, true); clips.push((x, yy) => yy - y); return g; },
    /** Remove what is farther than `ax` from the middle between heights y0 and y1 (sleeve ends, arm holes). */
    outside(ax, y0, y1) {
      for (const s of [1, -1]) {
        exact.box(s * (ax + 1), (y0 + y1) / 2, 0, 1, (y1 - y0) / 2, 2, 0, 0.002, true);
        ext.box(s * (ax + MARGIN + 1), (y0 + y1 - MARGIN) / 2, 0, 1, Math.max(0.001, (y1 - y0 - MARGIN) / 2), 2, 0, CUT, true);
        pull.box(s * (ax - MARGIN + 1), (y0 + y1 + MARGIN) / 2, 0, 1, (y1 - y0 + MARGIN) / 2, 2, 0, CUT, true);
      }
      clips.push((x, yy) => Math.min((x < 0 ? -x : x) - ax, y1 - yy, yy - y0));
      return g;
    },
    /** Cut a shape out: build(field, shrink, isSub) adds it to a field (smaller by `shrink`). */
    sub(build) {
      build(exact, 0, true); build(ext, MARGIN, true); build(pull, -MARGIN, true);
      const probe = new Field(); build(probe, 0, false);
      clips.push((x, y, z) => -probe.eval(x, y, z));
      return g;
    },
    part(name, order, box, shade, extra) {
      const clip = clips.length ? (x, y, z) => { let m = -1; for (let i = 0; i < clips.length; i++) { const v = clips[i](x, y, z); if (v > m) m = v; } return m; } : null;
      return { name, F: fn(exact), Fm: fn(ext), Fc: fn(pull), clip, order, box, bone: -1, shade, ...extra };
    },
  };
  return g;
}
// surf.w: 0 plain, 1 skin, 2 shirt (placket, buttons, collar drawn by the shader), 3 trousers (fly, pockets), 4 skirt (sways: anim.js)
const surfOf = (T, rough = 0.82, bump = 0.5, flag = 0) => [T.rough ?? rough, T.bump ?? bump, 0, T.detail === false && flag !== 4 ? 0 : flag];
const patOf = (T, scale) => (T.pattern ? [PAT[T.pattern] ?? 0, ...(T.pat || [scale, 0.5, 1])] : [PAT.cotton, 0, 0, 0]);

function topParts(P, L, T) {
  const g = garment(T.thick ?? 0.005);
  g.add((f) => { torso(f, P); arms(f, P); });
  g.below(T.type === 'dress' || T.tucked ? 0.99 : T.tails ?? 0.84);
  if (T.sleeves === 'long') g.outside(0.168, -1, 0.917);
  else if (T.sleeves === 'tank') g.outside(0.16, -1, 1.41);
  else g.outside(0.168, -1, T.sleeveEnd ?? 1.215);
  const neck = T.neck || 'crew';
  if (neck === 'boat') g.sub((f, s, sub) => f.cone(0, 1.405, 0.006, 0, 1.62, 0.008, 0.095 - s, 0.075 - s, 0.004, sub));
  else g.sub((f, s, sub) => f.cone(0, 1.395, 0.006, 0, 1.62, 0.008, (neck === 'crew' ? 0.063 : 0.066) - s, 0.058 - s, 0.004, sub));
  if (neck !== 'crew' && neck !== 'boat') {
    const depth = neck === 'v' ? 0.2 : neck === 'open' ? 0.085 : 0.05, rx = neck === 'v' ? 0.05 : 0.036;
    g.sub((f, s, sub) => f.ellipsoid(0, 1.43 - depth * 0.5, 0.11, rx - s, depth * 0.55 + 0.03 - s, 0.065, 0.004, sub));
  }
  return [g.part('top', T.layer ?? 1, [-0.5, 0.78, -0.3, 0.5, 1.56, 0.3], plainShade(T.color, T.color2, surfOf(T, 0.82, 0.5, T.type === 'dress' ? 0 : 2), patOf(T, 0.03), T.zones), { cell: 0 })];
}

function trousersPart(P, L, T) {
  // the legs hang loose (thicker than the leg), the waist is snug; the two are joined at the belt
  const looser = T.loose ?? 0.013, l = P.leg, rise = T.rise ?? 1.0, hem = T.hem ?? 0.065;
  const a = garment(looser), b = garment(0.007);
  a.add((f) => { legs(f, P); if (T.flare) for (const s of [1, -1]) f.cone(s * 0.108, 0.42, 0.012, s * 0.108, 0.07, 0.04, 0.056 * l + 0.002, 0.052 * l + T.flare - looser, 0.03); });
  b.add((f) => torso(f, P));
  a.above(rise).below(hem); b.above(rise);
  const pa = a.part('trousers', 0, 0, null), pb = b.part('trousers', 0, 0, null);
  const clip = (x, y, z) => Math.max(y - rise, hem - y);
  return [{ name: 'trousers', F: (x, y, z) => Math.min(pa.F(x, y, z), pb.F(x, y, z)), Fm: (x, y, z) => Math.min(pa.Fm(x, y, z), pb.Fm(x, y, z)), Fc: (x, y, z) => Math.min(pa.Fc(x, y, z), pb.Fc(x, y, z)), clip, order: T.layer ?? 2, box: [-0.5, 0.0, -0.32, 0.5, 1.08, 0.32], bone: -1, arms: false, shade: plainShade(T.color, T.color2, surfOf(T, 0.85, 0.5, 3), patOf(T, 0.012)) }];
}

function skirtPart(P, L, T) {
  const hem = T.hem ?? 0.6, fl = T.flare ?? 0.06, hp = P.hips, g = garment(0.006);
  g.add((f) => f.loft([
    [hem - 0.06, 0, 0.004, 0.21 * hp + fl, 0.155 * hp + fl * 0.8], [hem, 0, 0.004, 0.205 * hp + fl, 0.15 * hp + fl * 0.8], [(hem + 0.9) / 2, 0, 0.004, 0.2 * hp + fl * 0.4, 0.145 * hp + fl * 0.3],
    [0.9, 0, 0, 0.198 * hp, 0.135 * hp], [0.96, 0, -0.004, 0.17 * hp, 0.116], [1.02, 0, 0, 0.143 * P.waist, 0.1],
  ], 0.04));
  g.above(T.rise ?? 1.0).below(hem);
  return [g.part('skirt', 2, [-0.5, hem - 0.12, -0.32, 0.5, 1.08, 0.32], plainShade(T.color, T.color2, surfOf(T, 0.85, 0.5, 4), patOf(T, 0.03)), { legPull: T.legPull ?? 0.55, arms: false })];
}

function jacketPart(P, L, T) {
  const g = garment(T.thick ?? 0.011);
  g.add((f) => { torso(f, P); arms(f, P); });
  g.below(T.hem ?? 0.78).outside(0.168, -1, T.sleeves === 'short' ? 1.2 : 0.92);
  g.sub((f, s, sub) => f.cone(0, 1.39, 0.006, 0, 1.62, 0.008, 0.07 - s, 0.065 - s, 0.004, sub));
  g.sub((f, s, sub) => f.ellipsoid(0, 1.16, 0.14, 0.036 - s, 0.28 - s, 0.07, 0.004, sub));   // open at the front: the shirt shows
  const pat = T.pattern ? [PAT[T.pattern] ?? 0, ...(T.pat || [0.012, 0.5, 0.6])] : [PAT.tweed, 0.012, 0.5, 0.6];
  return [g.part('jacket', 4, [-0.5, 0.7, -0.3, 0.5, 1.56, 0.3], plainShade(T.color, T.color2, surfOf(T, 0.78, 0.55), pat))];
}

function beltPart(P, L, T) {
  const g = garment(0.012);
  g.add((f) => torso(f, P));
  g.below(0.972).above(1.016);
  const buckle = rgb(T.buckle || '#c9a24f'), leather = rgb(T.color);
  return [g.part('belt', 5, [-0.4, 0.9, -0.3, 0.4, 1.1, 0.3], (x, y, z, nx, ny, nz, ao, S) => {
    const k = AOK(ao), isB = Math.abs(x) < 0.027 && z > 0.07 && Math.abs(y - 0.994) < 0.017;
    const c = isB ? buckle : leather;
    put(S, c[0] * k, c[1] * k, c[2] * k, leather, isB ? [0.25, 0.1, 0.9, 0] : [0.45, 0.4, 0, 0], [isB ? 0 : PAT.leather, 0.004, 0, 0]);
  })];
}

function shoePart(P, L, T) {
  const g = garment(0.0085), top = T.boot ? 0.2 : 0.1;
  g.add((f) => {
    foot(f);
    for (const s of [1, -1]) f.ellipsoid(s * 0.108, 0.04, 0.095, 0.039, 0.03, 0.07, 0.02);
    if (T.boot) for (const s of [1, -1]) f.cone(s * 0.108, 0.09, 0.018, s * 0.108, 0.22, 0.012, 0.046, 0.05, 0.02);
  });
  g.above(top);
  const c = rgb(T.color), sole = mul(c, 0.4);
  return [g.part('shoes', 1, [-0.3, -0.03, -0.2, 0.3, T.boot ? 0.3 : 0.18, 0.3], (x, y, z, nx, ny, nz, ao, S) => {
    const k = AOK(ao), s = y < 0.022 || (y < 0.04 && z < 0.0 && ny < 0.2);
    const col = s ? [0.02, 0.018, 0.016] : c;
    put(S, col[0] * k, col[1] * k, col[2] * k, sole, s ? [0.8, 0.3, 0, 0] : [T.rough ?? 0.4, 0.3, 0, 0], [s ? 0 : PAT.leather, 0.003, 0, 0]);
  })];
}

// ---------------------------------------------------------------- hats
function hatPart(P, L, H) {
  const f = new Field(), w = P.face.width, band = H.band || H.color;
  let bandY = 1.752, pat = PAT.felt, surf = [0.85, 0.4, 0, 0];
  switch (H.type) {
    case 'straw':
      f.ellipsoid(0, 1.738, 0.004, 0.19, 0.01, 0.205, 0.01); f.ellipsoid(0, 1.775, 0.0, 0.1 * w, 0.065, 0.108, 0.025); cutBelow(f, 1.731); bandY = 1.757; pat = PAT.straw; break;
    case 'fedora':
      f.ellipsoid(0, 1.735, 0.004, 0.155, 0.009, 0.168, 0.01); f.ellipsoid(0, 1.78, 0.0, 0.096 * w, 0.07, 0.108, 0.03); f.ellipsoid(0, 1.832, 0.0, 0.03, 0.006, 0.07, 0.008, true); cutBelow(f, 1.729); bandY = 1.757; break;
    case 'police': case 'cap':
      f.ellipsoid(0, H.type === 'police' ? 1.768 : 1.758, 0.006, (H.type === 'police' ? 0.112 : 0.104) * w, H.type === 'police' ? 0.05 : 0.042, H.type === 'police' ? 0.122 : 0.116, 0.02);
      f.ellipsoid(0, 1.74, 0.128, 0.064, 0.007, 0.05, 0.008); cutBelow(f, 1.72); bandY = 1.742; break;
    case 'helmet':
      f.ellipsoid(0, 1.735, 0.002, 0.108 * w, 0.082, 0.122, 0.02); f.ellipsoid(0, 1.724, 0.002, 0.128 * w, 0.01, 0.142, 0.01); cutBelow(f, 1.715); bandY = 1.726; surf = [0.55, 0.3, 0.2, 0]; break;
    case 'beret':
      f.ellipsoid(0.018, 1.752, -0.004, 0.122, 0.04, 0.132, 0.03); cutBelow(f, 1.722); bandY = 1.73; break;
    case 'scarf':
      f.ellipsoid(0, 1.73, -0.018, 0.106 * w, 0.07, 0.116, 0.03); f.sphere(0, 1.71, -0.115, 0.032, 0.02); cutBelow(f, 1.665); bandY = -9; pat = PAT.cotton; break;
    default: return null;
  }
  const c = rgb(H.color), b = rgb(band);
  return {
    name: 'hat', F: fn(f), order: 6, box: HEAD_BOX, bone: B.Head, cell: 0.009,
    shade: (x, y, z, nx, ny, nz, ao, S) => {
      const k = AOK(ao), onBand = H.type !== 'beret' && y > bandY - 0.012 && y < bandY + 0.008 && Math.abs(nz) + Math.abs(nx) > 0.3, peak = (H.type === 'police' || H.type === 'cap') && z > 0.11 && y < 1.75;
      const col = peak ? [0.015, 0.014, 0.014] : onBand ? b : c;
      put(S, col[0] * k, col[1] * k, col[2] * k, c, peak ? [0.3, 0.2, 0.1, 0] : surf, [peak ? 0 : pat, 0.004, 0, 0]);
    },
  };
}

// ---------------------------------------------------------------- putting it together
export function dress(P, look, body, q) {
  const L = { ...BASE, ...look }, list = [], meshes = [];
  // skin: the body, with whatever covers it carved away
  CUT = Math.max(0.006, q.body * 0.8); MARGIN = Math.max(0.008, q.body * 1.6);
  const hair = hairPart(P, L, body);
  list.push({ name: 'skin', F: fn(body), order: 0, box: [-0.5, -0.05, -0.32, 0.5, 1.95, 0.32], bone: -1, shade: skinShade(L, P, hair && hair.mask) });
  meshes.push(eyeMeshes(L, body.eyes));
  const top = L.top || { type: L.dress ? 'dress' : L.police ? 'tunic' : 'shirt', color: L.shirt, color2: L.shirt2, sleeves: L.sleeves, neck: L.neck || (L.pleats ? 'open' : L.police ? 'crew' : 'open'), tucked: L.tucked ?? !!(L.police || L.pants), pattern: L.pattern };
  list.push(...topParts(P, L, top));
  if (L.skirt || L.dress) list.push(...skirtPart(P, L, L.skirtSpec || { color: L.skirt || top.color, hem: L.hem ?? 0.6, flare: L.flare ?? 0.06 }));
  else list.push(...trousersPart(P, L, L.bottom || { color: L.pants, flare: L.flare ?? 0, baggy: L.baggy ?? 0, pattern: L.pantsPattern }));
  if (L.jacket) list.push(...jacketPart(P, L, L.jacket));
  if (L.belt && !L.skirt && !L.dress && L.beltOn !== false) list.push(...beltPart(P, L, { color: L.belt, buckle: L.buckle }));
  if (!L.barefoot) list.push(...shoePart(P, L, { color: L.shoes, boot: L.boots }));
  if (hair) list.push(hair);
  if (L.hat) { const h = hatPart(P, L, L.hat); if (h) list.push(h); }
  return { list, meshes };
}
