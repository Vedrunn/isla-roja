// Where the road signs go, and which. nmroads.js lays the roads and finds their junctions; for every way in to a junction and every stretch of road it hands
// the planner what is there, and the planner chooses by the surroundings (the quarter, how built-up the place is, the sea beside the road, the hospital, the
// parks, the airport, the bridge, the edge of a quarter):
//   junctions   STOP or CEDA EL PASO (yield) by the kind of junction (a road that ends on another, a crossing of two streets, two avenues) and by how built-up it is;
//               the name of the street ahead on a blade over the sign; PEATONES (pedestrians) at a crossing on the avenues; hospital, airport and bridge signs on the
//               ways in; the one-way arrow at the corner of a one-way street in the old town, and NO ENTRE at its far end
//   roads       speed limits that follow the quarter (30 in the old town and the port, 40 on the avenues of Vedado, 50 and 60 in the open), a warning before a bend
//               (more on the coast road), the school sign by the parks, no parking on the avenues of the centre, the green board where a road crosses into another quarter
// The countryside gets a sign where it needs one; the city gets one where it can bear it. Every candidate is then checked (finish): not in a carriageway, not in a
// building, not on a slope the pole would float over, not within reach of a lamp or another sign; one that does not fit is moved along the road a little or dropped.

const hash = (a, b, c = 0) => { let h = Math.imul(Math.floor(a * 1.7) ^ 0x2c1b3c6d, 0x9E3779B1) ^ Math.imul(Math.floor(b * 1.7) ^ 0x297a2d39, 0x85EBCA6B) ^ Math.imul(c + 0x1b873593, 0xC2B2AE35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return ((h ^ (h >>> 17)) >>> 0) / 4294967296; };
const PRIO = { town: 0, stop: 1, yield: 2, noentry: 3, one: 4, bridge: 5, narrow: 5, hospital: 6, airport: 7, ped: 8, school: 9, curve: 10, junction: 10, speed: 11, name: 12, nopark: 13 };
const MIN_SEP = 3.4;   // metres between two signs' poles

/** The point sv metres along a line, and its right-hand normal (the line's own: nrm per point). */
function makeSpot(pts, s, nrm, total) {
  const n = pts.length;
  return (sv) => {
    sv = Math.max(0, Math.min(total, sv)); let lo = 0, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[mid] <= sv) lo = mid; else hi = mid; }
    const t = (sv - s[lo]) / (s[hi] - s[lo] || 1); let nx = nrm[lo][0] + (nrm[hi][0] - nrm[lo][0]) * t, nz = nrm[lo][1] + (nrm[hi][1] - nrm[lo][1]) * t; const L = Math.hypot(nx, nz) || 1;
    return { x: pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t, z: pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t, nx: nx / L, nz: nz / L };
  };
}

/**
 * `env`: { zoneAt(x, z) ('centro', 'vedado', 'town', 'industrial'), density(x, z) (0 open country .. 1 built up), solid(x, z, m) (inside a building or a game site),
 * districtAt(x, z), hospital {cx, cz}, parks [{cx, cz, hw, hd}], airport {cx, cz}, hAt }.  `lines`: the road lines (their names are in line.name).
 */
export function createPlanner(env, lines) {
  const cands = [], stats = {};
  const { zoneAt, density: dens, hAt } = env;
  // the one-way streets of the old town: a side street lying wholly in it, the direction chosen once and for all
  const oneWay = new Map();
  lines.forEach((l, li) => {
    if (l.kind !== 'side' || l.bridge || l.pts.length < 18) return;
    const a = l.pts[0], b = l.pts[l.pts.length - 1], m = l.pts[l.pts.length >> 1];
    if ([a, b, m].every(([x, z]) => zoneAt(x, z) === 'centro')) oneWay.set(li, hash(li, 7) < 0.5 ? 1 : -1);
  });
  const nearestTangent = (lj, x, z) => {   // the direction line lj runs in at the point of it nearest (x, z)
    const p = lines[lj].pts; let best = 1e9, bi = 1;
    for (let i = 1; i < p.length; i++) { const d = (p[i][0] - x) ** 2 + (p[i][1] - z) ** 2; if (d < best) { best = d; bi = i; } }
    const a = p[Math.max(0, bi - 1)], b = p[Math.min(p.length - 1, bi + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  };

  const planner = {
    cands, stats, oneWay,
    /** The planner for one line: ctx = { li, l, pts, s, nrm, hw, total, toJunction }. */
    line(ctx) {
      const { li, l, pts, s, nrm, hw, total, toJunction } = ctx, spot = makeSpot(pts, s, nrm, total), main = l.kind === 'main';
      let order = 0;
      /** A candidate `kind` at sv metres along the line, on the right-hand verge of the way travelled (dir), facing the drivers who come up to it. */
      const add = (kind, sv, dir, group, extra = {}) => {
        if (sv < 2 || sv > total - 2) return null;
        const at = (shift = 0) => { const c = spot(sv + dir * shift), off = hw + 0.8;   // (just behind the kerb: the walking line of the pavement is a metre further in, and the lamps stand between)
           return { x: c.x + c.nx * off * dir, z: c.z + c.nz * off * dir, nx: -dir * c.nz, nz: dir * c.nx }; };
        const q = { kind, prio: PRIO[group], order: order++, at, li, ...extra }; cands.push(q); return q;
      };
      const where = (sv) => { const c = spot(sv); return [c.x, c.z]; };
      return {
        add, spot, where,
        /** Does the way in `dir` to junction e give way: 'stop', 'yield' or null. */
        giveWay(e, dir) {
          const [x, z] = where(e.s - dir * Math.max(e.hw, 6.5)), zone = zoneAt(x, z), d = dens(x, z), r = hash(x, z, 1);
          if (e.end !== 0 && e.through) return null;                       // a road that goes straight on through a three-way node has the way
          if (e.end === 0 && e.tee) return null;                           // and so does one that another road ends on
          if (e.end !== 0 && e.acute) return d < 0.15 && r < 0.4 ? null : 'yield';   // a fork: the branch joins the other with a give-way, no stop
          if (e.end !== 0) {   // this road ends on another: it is the one that waits
            if (e.kind === 'main' || e.kind === 'bridge') return d > 0.35 || r < 0.7 ? 'stop' : 'yield';
            if (zone === 'centro' || zone === 'vedado') return r < 0.8 ? 'stop' : 'yield';
            if (d < 0.15) return r < 0.45 ? null : 'yield';   // a lonely junction in the open: most go without
            return r < 0.55 ? 'stop' : 'yield';
          }
          if (!main && (e.kind === 'main' || e.kind === 'bridge')) return 'stop';   // a side street across an avenue
          if (!main && e.kind === 'side') return d > 0.4 ? (r < 0.7 ? 'stop' : 'yield') : d > 0.15 && r < 0.4 ? 'yield' : null;   // two streets crossing
          if (main && e.kind === 'main') return zone === 'centro' || d > 0.5 ? 'stop' : 'yield';                                    // two avenues crossing
          return null;                                                                                                              // an avenue across a street has the way
        },
        /** Everything else that belongs on the way in to a junction: e the event, dir the way in, give what giveWay said, geom { cs (the crossing's place), ss (the stop line's), ho }. */
        approach(e, dir, give, geom) {
          const { cs, ss, ho, zebra } = geom, [x, z] = where(ss), zone = zoneAt(x, z), d = dens(x, z), other = e.other !== undefined ? lines[e.other] : null;
          const name = other?.name && !other.bridge ? other.name : null;
          const c0 = spot(e.s), tx = c0.nz * dir, tz = -c0.nx * dir;   // the way the driver is going
          const toward = (p, min, max, cos) => { const dx = p.cx - x, dz = p.cz - z, dd = Math.hypot(dx, dz); return dd > min && dd < max && (dx * tx + dz * tz) / dd > cos; };
          if (give) add(give, ss, dir, give, name && (d > 0.2 || zone !== 'town') ? { top: name } : {});
          else if (name && (zone === 'centro' || d > 0.3 || hash(x, z, 2) < 0.5)) add('name', e.s - dir * (ho + 1.2), dir, 'name', { text: name });
          // pedestrians: a zebra crossing on the avenues of the built-up quarters
          if (!give && zebra && d > 0.3) add('ped', cs - dir * 1.2, dir, 'ped');
          // the one-way streets of the old town: the arrow at the corner of a street that meets one (it points the way the one-way street runs)...
          if (e.other !== undefined && oneWay.has(e.other)) {
            const [ox, oz] = nearestTangent(e.other, x, z), od = oneWay.get(e.other), sv = e.s - dir * (ho + 1.0), c = spot(sv);
            add((ox * c.nx + oz * c.nz) * od * dir > 0 ? 'oneR' : 'oneL', sv, dir, 'one');   // (c.n * dir is the driver's right)
          }
          // ...and NO ENTRE at the far end of the one-way street itself, facing the drivers who would turn into it the wrong way
          if (e.end !== 0 && oneWay.get(li) === e.end) add('noentry', e.s - e.end * (ho + 3.0), -e.end, 'noentry');
          // what the junction is near
          if (main && env.hospital && toward(env.hospital, 30, 330, 0.2)) add('hospital', e.s - dir * (ho + 14), dir, 'hospital');
          if (main && env.airport && toward(env.airport, 120, 1500, 0.3) && hash(x, z, 3) < 0.7) add('airport', e.s - dir * (ho + 16), dir, 'airport');
          if (e.kind === 'bridge') { add('bridge', e.s - dir * (ho + 34), dir, 'bridge'); add('speed40', e.s - dir * (ho + 55), dir, 'speed'); }
          // the junction ahead, on the faster roads out of town: a T where the road ends on another, a cross where an avenue crosses one
          if (main && d < 0.45 && hash(x, z, 6) < 0.7) add(e.end !== 0 ? 'tjunc' : 'xjunc', e.s - dir * (ho + 48), dir, 'junction');
        },
        /** The signs of the open road: limits, bends, schools, no parking, and the board at the edge of a quarter. */
        along() {
          if (l.bridge) {   // the bay bridge: a warning and its limit on the way onto it from either end
            for (const dir of [1, -1]) { add('bridge', dir > 0 ? 12 : total - 12, dir, 'bridge'); add('speed40', dir > 0 ? 28 : total - 28, dir, 'speed'); }
            return;
          }
          const L = total, built = (sv) => { const [x, z] = where(sv); return [zoneAt(x, z), dens(x, z), x, z]; };
          const idxAt = (sv) => { let lo = 0, hi = pts.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[mid] <= sv) lo = mid; else hi = mid; } return lo; };
          const coast = (sv) => { const c = spot(sv), o = hw + 22; return hAt(c.x + c.nx * o, c.z + c.nz * o) < 0.4 || hAt(c.x - c.nx * o, c.z - c.nz * o) < 0.4; };   // (the sea within 22 m of the kerb)
          // ---- speed limits: the first on the way out of a junction (or soon after a road starts), then at an interval that grows with the open country
          if (L > (main ? 90 : 100)) for (const dir of [1, -1]) {
            let d = 14 + hash(li, 9, dir) * 10;
            while (d < L - 30) {
              const sv = dir > 0 ? d : L - d, [zone, dd, x, z] = built(sv);
              let v = zone === 'centro' || zone === 'industrial' ? 30 : dd > 0.45 ? (main ? 40 : 30) : dd > 0.15 ? (main ? 50 : 40) : (main ? (L > 700 ? 80 : 60) : 50);
              if (coast(sv)) v = Math.min(v, 40);
              if (toJunction[idxAt(sv)] > 16) add(`speed${v}`, sv, dir, 'speed');
              d += (dd > 0.45 ? (main ? 190 : 270) : dd > 0.15 ? (main ? 280 : 380) : (main ? 440 : 620)) * (0.85 + 0.3 * hash(x, z, 4));
            }
          }
          // ---- bends: the turn over 36 m, at its worst; a sign before it in either direction (the way the bend goes is the other way coming back)
          const hd = pts.map((_, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); });
          const turn = (i) => { let a = hd[Math.min(pts.length - 1, i + 6)] - hd[Math.max(0, i - 6)]; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
          let lastBend = -1e9;
          for (let i = 6; i < pts.length - 6; i++) {
            const a = turn(i), mag = Math.abs(a), seaside = i % 4 === 0 && coast(s[i]);
            if (mag < (seaside ? 0.35 : main ? 0.5 : 0.7) || mag < Math.abs(turn(i - 1)) || mag < Math.abs(turn(i + 1)) || s[i] - lastBend < 70 || toJunction[i] < 26) continue;
            const [, dd, x, z] = built(s[i]);
            if (dd > 0.5 && hash(x, z, 5) < 0.4) continue;   // (in the city a bend is a corner, and nobody is warned of every one)
            lastBend = s[i];
            const right = a > 0;   // turning towards the right-hand side of the way of increasing arc length
            add(right ? 'curveR' : 'curveL', s[i] - 36, 1, 'curve'); add(right ? 'curveL' : 'curveR', s[i] + 36, -1, 'curve');
          }
          // ---- schools by the parks
          for (const pk of env.parks || []) {
            let best = 1e9, bs = 0; for (let i = 0; i < pts.length; i++) { const dd = Math.hypot(pts[i][0] - pk.cx, pts[i][1] - pk.cz); if (dd < best) { best = dd; bs = s[i]; } }
            if (best < Math.max(pk.hw, pk.hd) + 38 && L > 40) { add('school', bs - 32, 1, 'school'); add('school', bs + 32, -1, 'school'); }
          }
          // ---- a school here and there in the built-up quarters, apart from the ones by the parks
          if (!main && L > 160) for (let sv = 70 + hash(li, 13) * 200; sv < L - 50; sv += 380 + hash(li, sv) * 200) {
            const [zone, dd, x, z] = built(sv); if (zone !== 'centro' && zone !== 'industrial' && dd > 0.3 && hash(x, z, 8) < 0.3) { add('school', sv, 1, 'school'); add('school', sv + 25, -1, 'school'); }
          }
          // ---- no parking on the avenues of the centre and Vedado
          if (main && L > 120) for (let sv = 50 + hash(li, 11) * 40; sv < L - 40; sv += 80 + hash(li, sv) * 40) {
            const [zone, dd] = built(sv); if ((zone === 'centro' || zone === 'vedado') && dd > 0.3) add('nopark', sv, sv % 2 < 1 ? 1 : -1, 'nopark');
          }
          // ---- the boards at the edge of a quarter, on the avenues and the longer streets
          if (main || L > 200) {
            const dn = pts.map(([x, z]) => env.districtAt(x, z));
            for (let i = 1; i < pts.length - 3; i++) {
              if (dn[i] === dn[i - 1]) continue;
              const after = dn.slice(i, i + 10).every((v) => v === dn[i]), before = dn.slice(Math.max(0, i - 6), i).every((v) => v === dn[i - 1]);
              if (!after || !before) continue;
              add(`town:${dn[i]}`, s[i] + 14, 1, 'town'); add(`town:${dn[i - 1]}`, s[i - 1] - 14, -1, 'town');
            }
          }
        },
      };
    },

    /**
     * Checks every candidate and returns the signs: [{ x, y, z, nx, nz, kind, top?, text? }]. `ok`: { paved (Grid of the pavements), lampNear(x, z, r), idx (the road index),
     * groundY(x, z, paved) the height of the foot }.
     */
    finish(ok) {
      const taken = new Map(), K = (x, z) => Math.floor(x / 8) * 65536 + Math.floor(z / 8), out = [];
      const near = (x, z, r) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of taken.get(K(x + i * 8, z + j * 8)) || []) if (Math.hypot(q[0] - x, q[1] - z) < r) return true; return false; };
      const fits = (p) => {
        if (hAt(p.x, p.z) < 0.9 || env.solid(p.x, p.z, 0.45) || ok.idx.onAny(p.x, p.z) < 0.6 || ok.lampNear(p.x, p.z, 2.6) || near(p.x, p.z, MIN_SEP)) return false;
        const h = hAt(p.x, p.z); for (const [dx, dz] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) if (Math.abs(hAt(p.x + dx, p.z + dz) - h) > 0.22) return false;   // (not on a slope the pole would float over)
        return true;
      };
      cands.sort((a, b) => a.prio - b.prio || a.order - b.order);
      for (const c of cands) {
        let p = null;
        for (const sh of [0, 2.5, -2.5, 5, -5, 8, -8]) { const q = c.at(sh); if (fits(q)) { p = q; break; } }
        if (!p) { stats.dropped = (stats.dropped || 0) + 1; continue; }
        const paved = !!ok.paved.pointIn(p.x, p.z), y = ok.groundY(p.x, p.z, paved);
        (taken.get(K(p.x, p.z)) || taken.set(K(p.x, p.z), []).get(K(p.x, p.z))).push([p.x, p.z]);
        const z = zoneAt(p.x, p.z), kind = c.kind.startsWith('town:') ? 'town' : c.kind.startsWith('speed') ? 'speed' : c.kind.startsWith('curve') ? 'curve' : c.kind.startsWith('one') ? 'one way' : c.kind;
        ((stats[z] ||= {})[kind] = (stats[z][kind] || 0) + 1);
        out.push({ x: p.x, y, z: p.z, nx: p.nx, nz: p.nz, kind: c.kind, ...(c.top ? { top: c.top } : {}), ...(c.text ? { text: c.text } : {}) });
      }
      return out;
    },
  };
  return planner;
}
