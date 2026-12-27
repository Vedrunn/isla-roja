// The district reorganization (docs/havana-buildings.md). It runs on the street fronts planStreetFronts (streetfronts.js) has planned,
// before the buildings are put up, and changes nothing about their size:
//   1. every building is classified (its quarter, its model's architecture and use) and counted;
//   2. El Capitolio and the Zona Industrial (and the airport) are left exactly as planned;
//   3. in the other quarters each building is repainted in the quarter's palette (pale in Vedado, Miramar, Centro, Monte Verde and Playa del
//      Este; many colours, faded and weathered, in La Víbora and Cerro);
//   4. the quarters meant to be spacious (Monte Verde, Miramar, Playa del Este, a little of Vedado) keep only part of their street fronts: the
//      lots left open become gardens and the new buildings those quarters need (modernist villas and mansions, beach hotels, resort
//      apartments, coastal restaurants, bungalows) go beside the streets on the free ground, drawn at the size of the existing buildings;
//   5. the shop floors of the commercial buildings are marked (development markers, placeholders.js).
// All choices come from seeded hashes of positions, so the city is the same in every game.
import { quarterAt, isPreserved, paintFor, hash2, RULES, COLOURFUL, INVENTORY, SHOPS } from './districts.js';
import { MODELS } from './herobuildings.js';
import { MARKERS } from './placeholders.js';

const FILL = { monteverde: 0.92, miramar: 0.7, vedado: 0.4, playa: 0.9 };   // how many of the free spots beside a street take a new building
const REPAINT = new Set(['building01', 'building02', 'building04', 'building05']);
const SHOP_TEXT = { building01: ['SHOP', 'PHARMACY', 'CAFÉ', 'BAKERY', 'SHOP'], building02: ['SHOP', 'MARKET', 'SHOP', 'SUPERMARKET'], building04: ['CAFÉ', 'RESTAURANT', 'CAFÉ'],
  building05: ['BANK', 'OFFICE', 'BANK'], building06: ['BODEGA', 'BAKERY', 'SHOP'] };

/** The civil placeholders' sizes (metres): the body (w x d x h), the garden left in front of it, beside it and behind it. */
const PLOTS = {
  villa:      { w: [15, 19], d: [11, 13], h: 6.8, fs: 5.5, side: 4, back: 4.5, label: 'VILLA', top: 9, flat: 5.0 },
  mansion:    { w: [24, 28], d: [14, 17], h: 9.0, fs: 7, side: 5, back: 6, label: 'MANSION', top: 11, flat: 5.5 },
  hotel:      { w: [38, 44], d: [16, 18], h: 25, fs: 10, side: 3, back: 6, label: 'HOTEL', top: 28, flat: 4.5 },
  resort:     { w: [28, 32], d: [13, 15], h: 14, fs: 7, side: 5, back: 6, label: 'HOLIDAY APARTMENTS', top: 16, flat: 4.5 },
  bungalow:   { w: [10, 13], d: [8, 10], h: 3.6, fs: 6, side: 5, back: 5, label: 'BEACH VILLA', top: 6, flat: 3.6 },
  restaurant: { w: [20, 24], d: [12, 14], h: 4.8, fs: 8, side: 4, back: 4, label: 'RESTAURANT', top: 8, flat: 3.6 },
};

/**
 * ctx: { sites (the planned hero sites; this removes the ones it leaves open from the array), removeSite, addSite, inSite, lines, idx, hAt,
 * SIDEWALK }. Returns { plots (the new placeholder buildings, for placeholders.js), extras (garden trees [kind, x, z, scale]), stats }.
 */
export function reorganize(ctx) {
  const { sites, removeSite, addSite, inSite, lines, idx, hAt, SIDEWALK } = ctx;
  const t0 = performance.now();
  const stats = { why: {},  inspected: 0, classified: 0, byModel: {}, byQuarter: {}, preserved: {}, removed: {}, repainted: 0, desaturated: 0, relocated: 0, placeholders: {}, markers: {}, unclassified: [] };
  const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };

  // ---- the main roads' points, to know which buildings stand on an avenue (apartment blocks and shops line the avenues)
  const mainCells = new Map(), MC = 40;
  for (const l of lines) if (l.kind === 'main' && !l.bridge) for (const [x, z] of l.pts) { const k = `${Math.floor(x / MC)},${Math.floor(z / MC)}`; (mainCells.get(k) || mainCells.set(k, []).get(k)).push(x, z); }
  const onMain = (x, z) => {
    const cx = Math.floor(x / MC), cz = Math.floor(z / MC);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = mainCells.get(`${cx + a},${cz + b}`); if (L) for (let i = 0; i < L.length; i += 2) if ((L[i] - x) ** 2 + (L[i + 1] - z) ** 2 < 38 * 38) return true; }
    return false;
  };

  // ---- 1-4: classify, keep or leave open, repaint
  const recent = new Map(), RC = 30;   // the paints given so far, by 30 m cell, so no two neighbours are alike
  const neighbourPaint = (x, z) => {
    const cx = Math.floor(x / RC), cz = Math.floor(z / RC); let best = null, bd = 28 * 28;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of recent.get(`${cx + a},${cz + b}`) || []) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p.name; } }
    return best;
  };
  const kept = [], freed = [];
  for (const s of sites.slice()) {
    const h = s.hero, id = h.id, q = quarterAt(s.cx, s.cz);
    stats.inspected++;
    if (INVENTORY[id]) stats.classified++; else stats.unclassified.push(id);
    bump(stats.byModel, id); (stats.byQuarter[q] ||= {}); bump(stats.byQuarter[q], id);
    s.quarter = q;
    if (isPreserved(q)) { bump(stats.preserved, q); kept.push(s); continue; }
    const rule = RULES[q] || RULES.centro;
    // in the spacious quarters the low buildings stay and the tall ones go first (a spacious quarter is not five-storey blocks in a field); the avenues keep theirs
    const tall = h.H > 20 ? 0.4 : h.H > 17 ? 0.75 : h.H > 13 ? 1.15 : 1.6, keep = onMain(s.cx, s.cz) ? rule.main : rule.keep < 0.9 ? Math.min(0.95, rule.keep * tall) : rule.keep;
    if (keep < 1 && hash2(s.cx, s.cz, 7) >= keep) {
      removeSite(s); sites.splice(sites.indexOf(s), 1); bump(stats.removed, q); freed.push({ q, x: s.cx, z: s.cz }); continue;
    }
    kept.push(s);
    const pal = paintFor(q, s.cx, s.cz, neighbourPaint(s.cx, s.cz));
    if (!pal) continue;
    if (REPAINT.has(id)) {
      h.look = pal.look; h.paintName = pal.name; stats.repainted++;
      const k = `${Math.floor(s.cx / RC)},${Math.floor(s.cz / RC)}`; (recent.get(k) || recent.set(k, []).get(k)).push({ x: s.cx, z: s.cz, name: pal.name });
    } else if (id === 'building06' && !COLOURFUL.has(q)) {
      h.look = { wall: [1.3, 1.27, 1.2], trim: [1.18, 1.16, 1.12], wood: [1, 1, 1] }; h.paintName = 'pale sandstone'; stats.repainted++;   // the bare golden stone washed paler in the pale quarters
    } else if (id === 'building07' && COLOURFUL.has(q)) {
      h.side = [0, 0, 0, 0.3]; h.look = { wall: [1.04, 1.04, 1.04], trim: [1, 1, 1], wood: [1, 1, 1] }; h.paintName = 'softened'; stats.repainted++;   // the Calle de Colores' pastels a little paler
    } else if (id === 'building07' && !COLOURFUL.has(q)) {
      h.side = [0, 0, 0, 0.92]; h.paintName = 'pale'; stats.desaturated++;     // the Calle de Colores houses lose their colours in the pale quarters (herobuildings.js: iSide.w)
      h.look = pal.look; stats.repainted++;
    }
  }

  // ---- 5: the shop floors
  for (const s of kept) {
    const spec = SHOPS[s.hero.id]; if (!spec) continue;
    if (hash2(s.cx, s.cz, 11) >= spec[1]) continue;
    const list = SHOP_TEXT[s.hero.id], text = list[Math.floor(hash2(s.cx, s.cz, 12) * list.length)], L = s.lot;
    const p = [L.o[0] + L.u[0] * L.L * 0.5 + L.b[0] * 0.5, L.o[1] + L.u[1] * L.L * 0.5 + L.b[1] * 0.5];
    MARKERS.push({ x: p[0], y: s.y + 4.5, z: p[1], text, kind: 'shop' }); bump(stats.markers, text);
  }

  // ---- 4b: the buildings these quarters need, on the free ground beside the streets
  const plots = [], extras = [], placed = [];
  const coast = (x, z) => { for (let r = 20; r <= 260; r += 20) for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; if (hAt(x + Math.cos(a) * r, z + Math.sin(a) * r) < 0.3) return r; } return 999; };
  const pick = (table, r) => { let tot = 0; for (const v of Object.values(table)) tot += v; let t = r * tot; for (const [k, v] of Object.entries(table)) if ((t -= v) <= 0) return k; return Object.keys(table)[0]; };
  const limit = { hotel: 7, resort: 9, restaurant: 6 }, used = {};
  const order = [...lines].filter((l) => !l.bridge && l.pts.length > 4).sort((a, b) => b.pts.length - a.pts.length);
  for (const q of ['monteverde', 'miramar', 'vedado', 'playa']) {
    const rule = RULES[q].infill; if (!rule) continue;
    const passes = q === 'playa' ? [['hotel'], ['resort'], ['restaurant'], ['bungalow', 'villa']] : [Object.keys(rule)];
    for (const pass of passes) for (const l of order) {
      const P = l.pts;
      for (let i = 3; i < P.length - 3; i += 2) {
        const [x, z] = P[i];
        if (quarterAt(x, z) !== q) continue;
        let tx = P[i + 1][0] - P[i - 1][0], tz = P[i + 1][1] - P[i - 1][1]; const TL = Math.hypot(tx, tz) || 1; tx /= TL; tz /= TL;
        for (const side of [-1, 1]) {
          const r = hash2(x, z, side * 5 + 3);
          let kind;
          if (q === 'playa') kind = pass.length > 1 ? pass[r < 0.6 ? 0 : 1] : pass[0];
          else { const t = {}; for (const k of pass) if (rule[k] > 0) t[k] = rule[k]; if (!Object.keys(t).length) continue; kind = pick(t, hash2(x, z, side * 5 + 4)); if (q === 'vedado' && l.kind === 'main') continue; }
          if (hash2(x, z, side * 5 + 6) > FILL[q]) continue;   // not every free spot is taken: gardens, empty plots
          if (limit[kind] && (used[kind] || 0) >= limit[kind]) continue;
          if (q === 'playa' && (kind === 'hotel' || kind === 'resort' || kind === 'restaurant') && coast(x, z) > 230) continue;
          const spec = PLOTS[kind], w = spec.w[0] + hash2(x, z, 21) * (spec.w[1] - spec.w[0]), d = spec.d[0] + hash2(x, z, 22) * (spec.d[1] - spec.d[0]);
          const hwP = w / 2 + spec.side, hdP = spec.fs + d + spec.back, hdH = hdP / 2;
          let done = false, acc = null;
          for (const extra of (q === 'playa' && limit[kind] ? [0, 8, 20, 40] : [0, 4, 8])) {
            if (done) break;
              const nx = -tz * side, nz = tx * side, off = l.hw + SIDEWALK + 1.5 + hdH + extra;
            const cx = x + nx * off, cz = z + nz * off, a = Math.atan2(-nx, -nz), c = Math.cos(a), s = Math.sin(a);
            const W = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
            // the plot: clear dry ground in this quarter, level enough, off the roads and every other building
            let lo = Infinity, hi = -Infinity, ok = true;
            for (let ix = 0; ok && ix <= 6; ix++) for (let iz = 0; ok && iz <= 5; iz++) {
              const [wx, wz] = W(-hwP + (2 * hwP * ix) / 6, -hdH + (2 * hdH * iz) / 5), hh = hAt(wx, wz);
              const why = hh < 1.2 ? 'water' : idx.onAny(wx, wz) < SIDEWALK + 0.4 ? 'road' : inSite(wx, wz, 1.5) ? 'site' : quarterAt(wx, wz) !== q ? 'quarter' : null;
              if (why) { ok = false; bump(stats.why, q + ':' + why); break; }
              lo = Math.min(lo, hh); hi = Math.max(hi, hh);
            }
            if (ok && hi - lo > spec.flat) { bump(stats.why, q + ':flat'); continue; }
            if (!ok) continue;
            if (placed.some((p) => (p.cx - cx) ** 2 + (p.cz - cz) ** 2 < (Math.hypot(p.hw, p.hd) + Math.hypot(hwP, hdH)) ** 2 && overlap(p, { cx, cz, hw: hwP, hd: hdH, c, s }))) continue;
            // the floor at the body's highest ground, with a foundation down to the lowest
            const zc = hdH - spec.fs - d / 2;
            let yF = -Infinity, yL = Infinity;
            for (const [lx, lz] of [[-w / 2, zc - d / 2], [w / 2, zc - d / 2], [-w / 2, zc + d / 2], [w / 2, zc + d / 2], [0, zc]]) { const hh = hAt(...W(lx, lz)); yF = Math.max(yF, hh); yL = Math.min(yL, hh); }
            const site = { kind: 'plot', plot: kind, cx, cz, hw: hwP, hd: hdH, a, c, s, y: yF + 0.1 }; addSite(site); placed.push(site);
            const pal = paintFor(q, cx, cz, null, 40);
            const wall = ['blanco', 'marfil', 'crema', 'beige', 'gris', 'arena', 'azulpal'].includes(pal.name) ? PALETTE_HEX[pal.name] : '#ece4cf';
            plots.push({ kind, site, x: cx, z: cz, a, y: yF + 0.1, foot: yL, o: { w, d, h: spec.h, zc, pal: wall, trim: kind === 'villa' ? '#f4f1e8' : '#efe8d6', pw: 2 * hwP, fz: hdH - 1.2 }, plinth: [w + 0.6, d + 0.6, 0, zc],
              collide: [[w / 2, d / 2, 0, zc, spec.h]], label: spec.label, top: spec.top, quarter: q });
            done = true; acc = { cx, cz, W, zc };
          }
          if (!done) continue;
          const { cx, cz, W, zc } = acc;
          used[kind] = (used[kind] || 0) + 1; bump(stats.placeholders, kind);
          // the garden: trees and palms in the back and at the sides (a hotel plants its own grounds: hotels.js)
          const nt = kind === 'hotel' ? 0 : 4 + Math.floor(hash2(cx, cz, 31) * 4);
          for (let t = 0; t < nt; t++) {
            const lx = (hash2(cx, cz, 40 + t) - 0.5) * (2 * hwP - 4), lz = -hdH + 2.5 + hash2(cx, cz, 60 + t) * (hdP * 0.55 - 3);
            if (Math.abs(lx) < w / 2 + 1.5 && lz > zc - d / 2 - 1.5 && lz < zc + d / 2 + 1.5) continue;
            const [gx, gz] = W(lx, lz); extras.push([hash2(cx, cz, 80 + t) < 0.55 ? 'palm' : hash2(cx, cz, 90 + t) < 0.5 ? 'tree' : 'bush', gx, gz, 0.9 + hash2(cx, cz, 100 + t) * 0.5]);
          }
        }
      }
    }
  }
  stats.relocated = 0;
  stats.ms = Math.round(performance.now() - t0);
  freed.sort((a, b) => hash2(a.x, a.z, 3) - hash2(b.x, b.z, 3));
  return { plots, extras, freed, stats };
}

const PALETTE_HEX = { blanco: '#f3f0e8', marfil: '#ece4cf', crema: '#e8dcb8', beige: '#d9c9a4', gris: '#cdccc8', arena: '#dccb9e', azulpal: '#bcd3dc' };

/** Do two plot rectangles overlap (separating-axis test; a margin of nothing: the plots already include their gardens)? */
function overlap(A, B) {
  for (const R of [A, B]) for (const ax of [[R.c, -R.s], [R.s, R.c]]) {
    const proj = (Q) => { const e = Q.hw * Math.abs(ax[0] * Q.c - ax[1] * Q.s) + Q.hd * Math.abs(ax[0] * Q.s + ax[1] * Q.c); const m = Q.cx * ax[0] + Q.cz * ax[1]; return [m - e, m + e]; };
    const [a0, a1] = proj(A), [b0, b1] = proj(B);
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}
export { MODELS };
