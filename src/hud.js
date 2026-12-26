// 1970s HUD: printed-city minimap with a thin brass rim and the health round it, a plain speedometer (only while driving), and the city plan (M): drag to move it, wheel to zoom,
// click to put down numbered checkpoints, and the shortest way along the streets to them.
import { BOUNDS } from './world.js';
import { MAP_TINT } from './city.js';
import { ROMAN } from './util.js';
import { OX, OZ, GW, GH, SCALE, K, MARKS } from './nmdata.js';
import { Navigator } from './route.js';
import { store } from './prefs.js';
import { SIGHT } from './wantedconfig.js';
import { ATLAS, RADAR, drawWorld, drawAtlasLabels, blip, terrain } from './atlas.js';
import { drawPin } from './pins.js';

const $ = (id) => document.getElementById(id);
const MS = 1.5;   // minimap bitmap: px per metre
const MSB = 2;    // city plan bitmap: px per metre (drawn the first time the plan is opened; the city is 2.6 km across)
// What the city plan (M) shows. North is up, as on the map of Havana the plan follows.
const CITY_PLAN = { x0: BOUNDS.minX, x1: BOUNDS.maxX, z0: BOUNDS.minZ, z1: BOUNDS.maxZ };
const ISLAND_PLAN = { x0: OX, x1: OX + GW * SCALE, z0: OZ, z1: OZ + GH * SCALE };
const ZOOM_MAX = 7; // px per metre on screen at the closest zoom
const TILE = 400;   // metres of the printed plan in one tile (tiles are drawn the first time they are seen, at the zoom's sharpness)
const HP_SEGS = 10; // pieces in the health arc round the minimap

export class HUD {
  constructor(city, island) {
    this.island = island || null;
    if (this.island) { terrain(this.island, ATLAS); terrain(this.island, RADAR); } // the map's and the radar's land, made once while loading
    this.city = city;
    this.el = {
      hud: $('hud'),
      card: $('mission-card'), num: $('mc-num'), title: $('mc-title'), obj: $('mc-obj'), objEn: $('mc-obj-en'),
      extra: $('mc-extra'), timer: $('mc-timer'), day: $('day'), pesos: $('pesos'), passFill: $('pass-fill'), district: $('district'),
      prompt: $('prompt'), toasts: $('toasts'), route: $('route-info'), mapRoute: $('map-route'),
    };
    this.mini = $('minimap').getContext('2d');
    this.gauge = $('gauge').getContext('2d');
    this.drawBezel();
    this.labels = city.labels; this.pois = city.pois || [];
    this.tiles = new Map(); this.planIndex();
    this.promptSet = false;
    this.nav = null;      // set by main.js once the game object exists
    this.view = null;     // the city plan's centre (world metres) and zoom (screen px per metre)
    this.listenMap();
  }

  /**
   * The minimap's rim, drawn once on #minimap-bezel (232 css px, at twice the resolution; the window's edge is at r = 88.6): a thin dark band
   * with a brass hairline on its inside and a faint one outside. The middle is left clear for the map.
   * Round its left side, on #hp-ring, the health: an arc broken into HP_SEGS pieces that empty from the top (setHealth).
   */
  drawBezel() {
    const cv = $('minimap-bezel'); if (!cv) return;
    const g = cv.getContext('2d'), c = 116, TAU = Math.PI * 2;
    g.scale(cv.width / 232, cv.width / 232);
    g.beginPath(); g.arc(c, c, 95, 0, TAU); g.arc(c, c, 88, 0, TAU); g.fillStyle = 'rgba(12,8,5,.55)'; g.fill('evenodd');
    g.lineWidth = 1.3; g.strokeStyle = 'rgba(217,164,65,.8)'; g.beginPath(); g.arc(c, c, 88.6, 0, TAU); g.stroke();
    g.lineWidth = 1; g.strokeStyle = 'rgba(240,220,174,.25)'; g.beginPath(); g.arc(c, c, 95, 0, TAU); g.stroke();
    // the health arc: a dim track and a fill per piece, from the bottom (115°) round the left to the top (245°)
    const svg = $('hp-ring'); if (!svg) return;
    const R = 101.5, A0 = 115, A1 = 245, GAP = 2.2, pt = (a) => `${(c + R * Math.cos((a * Math.PI) / 180)).toFixed(2)} ${(c + R * Math.sin((a * Math.PI) / 180)).toFixed(2)}`;
    let html = '';
    for (let i = 0; i < HP_SEGS; i++) {
      const a = A0 + ((A1 - A0) * i) / HP_SEGS + GAP / 2, b = A0 + ((A1 - A0) * (i + 1)) / HP_SEGS - GAP / 2, d = `M${pt(a)} A${R} ${R} 0 0 1 ${pt(b)}`;
      html += `<path class="bg" d="${d}"/><path class="fg" d="${d}" pathLength="1"/>`;
    }
    svg.innerHTML = html;
    this.hpSegs = [...svg.querySelectorAll('.fg')];
    this.hpShown = -1;
  }

  /** The health arc round the minimap: f is 0..1. Dim when full, red and blinking when low. */
  setHealth(f) {
    const svg = $('hp-ring'); if (!svg || !this.hpSegs) return;
    const k = Math.round(Math.max(0, Math.min(1, f)) * 200) / 200;
    if (k === this.hpShown) return;
    this.hpShown = k;
    this.hpSegs.forEach((p, i) => { const u = Math.max(0, Math.min(1, k * HP_SEGS - i)); p.style.strokeDasharray = `${u} 1`; p.style.visibility = u > 0 ? '' : 'hidden'; });
    svg.classList.toggle('full', k >= 1); svg.classList.toggle('low', k < 0.3);
  }

  /** Where everything on the printed plan lies, so a tile draws only what falls on it; and which tiles have anything at all. */
  planIndex() {
    const city = this.city, bbP = (P) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, z] of P) { if (x < a) a = x; if (z < b) b = z; if (x > c) c = x; if (z > d) d = z; } return [a, b, c, d]; };
    const roads = (city.roads || []).map((rd) => ({ rd, bb: [Math.min(rd.ax, rd.bx) - rd.w, Math.min(rd.az, rd.bz) - rd.w, Math.max(rd.ax, rd.bx) + rd.w, Math.max(rd.az, rd.bz) + rd.w] }));
    const blocks = city.blocks.map((b) => ({ b, bb: bbP(b.poly) }));
    const buildings = city.buildings.map((b) => ({ b, bb: b.poly ? bbP(b.poly) : [b.x0, b.z0, b.x1, b.z1] }));
    const used = new Set();
    for (const { bb } of [...roads, ...blocks]) for (let tx = Math.floor(bb[0] / TILE); tx <= Math.floor(bb[2] / TILE); tx++) for (let tz = Math.floor(bb[1] / TILE); tz <= Math.floor(bb[3] / TILE); tz++) used.add(tx + ':' + tz);
    if (!this.island) for (let tx = Math.floor((BOUNDS.minX - 30) / TILE); tx <= Math.floor((BOUNDS.maxX + 30) / TILE); tx++) for (let tz = Math.floor((BOUNDS.minZ - 30) / TILE); tz <= Math.floor((BOUNDS.maxZ + 30) / TILE); tz++) used.add(tx + ':' + tz);
    this.idx = { roads, blocks, buildings, used };
  }
  /** The printed plan in world metres (ctx already turned to world coordinates): the tiles that cover x0..x1, z0..z1, at `ms` px per metre. */
  drawPlan(ctx, ms, x0, z0, x1, z1) {
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor(x1 / TILE); tx++) for (let tz = Math.floor(z0 / TILE); tz <= Math.floor(z1 / TILE); tz++) {
      if (!this.idx.used.has(tx + ':' + tz)) continue;
      ctx.drawImage(this.renderTile(ms, tx, tz), tx * TILE, tz * TILE, TILE + 0.4 / ms, TILE + 0.4 / ms);
    }
  }
  /** One tile of the printed plan, TILE metres square at `ms` px per metre (kept in a small cache, least recently seen dropped first). */
  renderTile(ms, tx, tz) {
    const key = ms + ':' + tx + ':' + tz; let c = this.tiles.get(key);
    if (c) { this.tiles.delete(key); this.tiles.set(key, c); return c; }
    const W = Math.round(TILE * ms), H = W, k = ms / MS, x0 = tx * TILE, z0 = tz * TILE, M = 30;
    c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const X = (x) => (x - x0) * ms, Z = (z) => (z - z0) * ms, hit = (bb) => bb[0] < x0 + TILE + M && bb[2] > x0 - M && bb[1] < z0 + TILE + M && bb[3] > z0 - M;
    const city = this.city;
    // sea with engraved hatching
    if (!this.island) { // the island's own sea shows through instead
      g.fillStyle = '#7fb0ac'; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(40,80,90,.18)'; g.lineWidth = 2 * k;
      for (let y = 0; y < H; y += 10 * k) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    }
    if (!this.island) city.extras?.paint(g, X, Z, ms); // far shore, river, La Punta (on the island its own land shows through)
    // every street as a cream ribbon with a thin outline, then the blocks
    g.lineCap = 'round';
    const roads = this.idx.roads.filter((r) => hit(r.bb)).map((r) => r.rd);
    for (const [pass, color, extra] of [[0, 'rgba(60,45,30,.55)', 1.6], [1, '#f6eed8', 0]]) {
      g.strokeStyle = color;
      for (const rd of roads) { g.lineWidth = (rd.w + extra) * ms; g.beginPath(); g.moveTo(X(rd.ax), Z(rd.az)); g.lineTo(X(rd.bx), Z(rd.bz)); g.stroke(); }
    }
    for (const { b, bb } of this.idx.blocks) {
      if (!hit(bb)) continue;
      const open = b.kind === 'plaza' || b.kind === 'monument';
      g.fillStyle = open ? '#c9d3a3' : '#e4d6b4';
      g.beginPath(); b.poly.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(60,45,30,.35)'; g.lineWidth = 1.5 * k; g.stroke();
    }
    for (const { b, bb } of this.idx.buildings) {
      if (!hit(bb)) continue;
      g.fillStyle = MAP_TINT[b.style] || '#cbb994';
      g.strokeStyle = 'rgba(50,35,25,.45)'; g.lineWidth = k;
      g.beginPath();
      if (b.poly) { b.poly.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); }
      else g.rect(X(b.x0), Z(b.z0), (b.x1 - b.x0) * ms, (b.z1 - b.z0) * ms);
      g.fill(); g.stroke();
    }
    g.fillStyle = 'rgba(70,110,60,.55)';
    for (const [x, z] of city.trees) { if (x < x0 - 5 || x > x0 + TILE + 5 || z < z0 - 5 || z > z0 + TILE + 5) continue; g.beginPath(); g.arc(X(x), Z(z), 2.4 * k, 0, 7); g.fill(); }
    this.tiles.set(key, c); if (this.tiles.size > 80) this.tiles.delete(this.tiles.keys().next().value);
    return c;
  }
  /** The island's highways and tracks over the land (ctx in world metres, `k` screen px per metre), and every bridge with its parapets. */
  drawHighways(ctx, x0, z0, x1, z1, k) {
    const isl = this.island; if (!isl) return;
    const inBox = (p) => p[0] > x0 && p[0] < x1 && p[1] > z0 && p[1] < z1, step = k < 0.25 ? 6 : k < 0.6 ? 3 : 1, px = 1 / k;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const pass of [0, 1]) for (const r of isl.roads) {
      const dirt = r.surface === 'dirt', w = Math.max(r.w * (dirt ? 0.8 : 1), (dirt ? 2 : 3) * px);
      ctx.strokeStyle = pass ? (dirt ? '#e6d5a8' : '#f6eed8') : 'rgba(60,45,30,.7)'; ctx.lineWidth = w + (pass ? 0 : Math.max(2.4, 2.2 * px));
      ctx.beginPath(); let on = false;
      for (let i = 0; i < r.pts.length; i += step) {
        const p = r.pts[Math.min(i, r.pts.length - 1)]; if (!inBox(p)) { on = false; continue; }
        if (on) ctx.lineTo(p[0], p[1]); else { ctx.moveTo(p[0], p[1]); on = true; }
      }
      const e = r.pts.at(-1); if (on && inBox(e)) ctx.lineTo(e[0], e[1]);
      ctx.stroke();
    }
    // bridges: the deck in its own grey, a dark parapet either side and its shadow on the water
    for (const d of isl.decks || []) {
      if (d.x1 < x0 || d.x0 > x1 || d.z1 < z0 || d.z0 > z1) continue;
      const P = d.pts, side = (o) => P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - ((b[1] - a[1]) / l) * o, p[1] + ((b[0] - a[0]) / l) * o]; });
      const line = (Q, w, c) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); Q.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); };
      const hw = Math.max(d.hw, 2 * px);
      line(side(-hw * 0.6).map(([x, z]) => [x + 2.5 * px, z + 2.5 * px]), hw * 2 + 3 * px, 'rgba(20,40,50,.35)');
      line(P, hw * 2 + 2.4 * px, '#3a2e22'); line(P, hw * 2, d.rail ? '#8a8478' : '#ddd3bd');
      for (const o of [-hw, hw]) line(side(o), Math.max(0.7, 1.1 * px), '#2a2018');
    }
  }
  /** Pixel position of a world point on a bitmap drawn at `ms` px per metre. */
  at(ms, x, z) { return [(x - BOUNDS.minX + 30) * ms, (z - BOUNDS.minZ + 30) * ms]; }

  /**
   * The pins of the hospital, the gun shop and El Capitolio (pins.js). On the minimap (`clipR`: its radius) one that is off the dial is held on the rim, with its head
   * on the rim; on the city plan (`labels`) each has its name beside it.
   */
  drawPins(ctx, to, scale, clipR, g, labels = false, W = 0, H = 0) {
    for (const p of g?.pins?.list || []) {
      let [x, y] = to(p.x, p.z), k = scale, tip = y;
      if (clipR) {
        const dx = x - clipR, dy = y - clipR, dd = Math.hypot(dx, dy), lim = clipR - 17;
        if (dd > lim) { x = clipR + (dx / dd) * lim; y = clipR + (dy / dd) * lim; k *= 0.85; tip = y + 19 * k; }
      } else if (x < -30 || y < -40 || x > W + 30 || y > H + 30) continue;
      drawPin(ctx, x, tip, p.color, p.glyph, k);
      if (labels) {
        ctx.font = '700 12px Oswald, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(246,238,216,.95)'; ctx.strokeText(p.name, x + 15 * k, tip - 19 * k); ctx.fillStyle = '#1c1a16'; ctx.fillText(p.name, x + 15 * k, tip - 19 * k);
      }
    }
  }

  /** Little round badges for the hospital, the gun shop and the cemetery. */
  drawPois(ctx, to, scale, clipR) {
    for (const p of this.pois) {
      const [x, y] = to(p.x, p.z);
      if (clipR && Math.hypot(x - clipR, y - clipR) > clipR - 12) continue;
      const r = 8 * scale;
      ctx.fillStyle = p.icon === 'cross' ? '#f4f1e8' : p.icon === 'gun' ? '#1c1a16' : '#8a8478'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
      if (p.icon === 'cross') { ctx.fillStyle = '#c8102e'; ctx.fillRect(x - r * 0.2, y - r * 0.6, r * 0.4, r * 1.2); ctx.fillRect(x - r * 0.6, y - r * 0.2, r * 1.2, r * 0.4); }
      else if (p.icon === 'gun') { ctx.fillStyle = '#d9a441'; ctx.fillRect(x - r * 0.6, y - r * 0.25, r * 1.1, r * 0.3); ctx.fillRect(x - r * 0.1, y - r * 0.05, r * 0.3, r * 0.6); }
      else { ctx.fillStyle = '#f4f1e8'; ctx.fillRect(x - r * 0.12, y - r * 0.6, r * 0.24, r * 1.2); ctx.fillRect(x - r * 0.45, y - r * 0.3, r * 0.9, r * 0.24); }
    }
  }

  /** Upright labels drawn in screen space with any world→screen transform. */
  drawLabels(ctx, to, scale, clipR) {
    // big names first; a label that would land on top of one already drawn is skipped
    const rank = { district: 0, poi: 1, water: 2, street: 3 }, placed = [];
    const order = this.labelOrder ??= [...this.labels].sort((a, b) => (rank[a.kind] ?? 4) - (rank[b.kind] ?? 4));
    for (const l of order) {
      const [x, y] = to(l.x, l.z);
      if (clipR && Math.hypot(x - clipR, y - clipR) > clipR - 10) continue;
      if (!clipR && (x < -80 || y < -40 || x > ctx.canvas.width + 80 || y > ctx.canvas.height + 40)) continue;
      const size = l.kind === 'district' ? 15 : l.kind === 'water' ? 12 : 10;
      ctx.font = `${l.kind === 'water' ? 'italic ' : ''}700 ${Math.round(size * scale)}px Oswald, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(l.text).width / 2 + 3, h = size * scale * 0.6 + 2;
      if (placed.some((r) => Math.abs(r.x - x) < r.w + w && Math.abs(r.y - y) < r.h + h)) continue;
      placed.push({ x, y, w, h });
      ctx.lineWidth = 3; ctx.strokeStyle = l.kind === 'water' ? 'rgba(40,80,90,.5)' : 'rgba(246,238,216,.9)'; ctx.strokeText(l.text, x, y);
      ctx.fillStyle = l.kind === 'district' ? '#c8102e' : l.kind === 'water' ? '#f6eed8' : '#3a2e22';
      ctx.fillText(l.text, x, y);
    }
  }

  /** The island under the minimap: the radar drawn from the live world (atlas.js), darker so the streets, highways and the route read at speed. */
  drawIslandMini(ctx, P, phi, m, R, g = this.lastG) {
    const r = R / m + 30;
    ctx.save(); ctx.translate(R, R); ctx.rotate(phi); ctx.scale(m, m); ctx.translate(-P.x, -P.z);
    drawWorld(ctx, g, m, { x0: P.x - r, z0: P.z - r, x1: P.x + r, z1: P.z + r }, RADAR, { minStreet: 2.2, minAvenue: 3.2, streetK: 0.5, buildings: false });
    ctx.restore();
    const cos = Math.cos(phi), sin = Math.sin(phi);
    for (const [, kp, icon, cat, show = true] of MARKS) { // the landmarks as symbols (the minor ones only on the big map)
      if (!show) continue;
      const [wx, wz] = K(...kp), dx = (wx - P.x) * m, dz = (wz - P.z) * m, x = R + dx * cos - dz * sin, y = R + dx * sin + dz * cos;
      if (Math.hypot(x - R, y - R) > R - 10) continue;
      blip(ctx, x, y, icon, cat, 6.5);
    }
  }

  /** The route to every mark, in blue: the way along the streets is solid, the walk onto and off the street is dashed. `w` is the line width. */
  drawRoute(ctx, to, w, count = Infinity) {
    const nav = this.nav; if (!nav) return;
    ctx.save(); ctx.lineJoin = ctx.lineCap = 'round';
    nav.legs.slice(0, count).forEach((leg, i) => {
      if (!leg) return;
      const pts = leg.pts.map(([x, z]) => to(x, z)), first = i === 0, last = pts.length - 1;
      const path = (a, b) => { ctx.beginPath(); for (let j = a; j <= b; j++) (j === a ? ctx.moveTo(...pts[j]) : ctx.lineTo(...pts[j])); };
      const a = !leg.direct && leg.walkStart > 3 && last > 2 ? 1 : 0, b = !leg.direct && leg.walkEnd > 3 && last > 2 ? last - 1 : last;
      if (leg.direct) ctx.setLineDash([w * 1.6, w * 1.4]);
      for (const [lw, color] of [[w + 4, 'rgba(18,22,40,.9)'], [w, first ? '#4f93ff' : '#9fbff2']]) { ctx.lineWidth = lw; ctx.strokeStyle = color; path(a, b); ctx.stroke(); }
      ctx.setLineDash([w * 1.1, w * 1.1]); ctx.lineWidth = Math.max(2, w * 0.55); ctx.strokeStyle = first ? '#1f4f9a' : '#5e7fba';
      if (a === 1) { path(0, 1); ctx.stroke(); }
      if (b < last) { path(b, last); ctx.stroke(); }
      ctx.setLineDash([]);
    });
    ctx.restore();
  }

  /**
   * The way to where the player is going, as one line from the player's own position: along the streets to their next mark or, with no mark,
   * to the mission objective (gold for the next mission, red while one is running). Arrowheads show which way to drive; the part of the
   * route already behind the player is cut off, so the line shortens as they go. `onlyObjective` skips the marks (the city plan draws those itself).
   */
  drawGoalRoute(ctx, to, P, w, onlyObjective = false) {
    const nav = this.nav; if (!nav) return;
    const marked = nav.marks.length > 0, leg = marked ? (onlyObjective ? null : nav.legs[0]) : nav.guide;
    if (!leg || leg.pts.length < 2) return;
    const { pts: world, walkIn } = trimRoute(leg.pts, P), pts = world.map(([x, z]) => to(x, z));
    const fill = marked ? '#4f93ff' : this.lastG?.missions?.active ? '#ff6b5b' : '#f2c14e';
    const path = (a) => { ctx.beginPath(); for (let j = a; j < pts.length; j++) (j === a ? ctx.moveTo(...pts[j]) : ctx.lineTo(...pts[j])); };
    ctx.save(); ctx.lineJoin = ctx.lineCap = 'round';
    if (leg.direct) ctx.setLineDash([w * 1.6, w * 1.4]);
    const from = walkIn && !leg.direct ? 1 : 0; // the step from the player onto the street is drawn thin and dashed
    for (const [lw, color] of [[w + 4, 'rgba(18,22,40,.9)'], [w, fill]]) { ctx.lineWidth = lw; ctx.strokeStyle = color; path(from); ctx.stroke(); }
    ctx.setLineDash([]);
    if (from) { ctx.setLineDash([w * 0.9, w * 0.9]); ctx.lineWidth = Math.max(2, w * 0.55); ctx.strokeStyle = fill; ctx.beginPath(); ctx.moveTo(...pts[0]); ctx.lineTo(...pts[1]); ctx.stroke(); ctx.setLineDash([]); }
    chevrons(ctx, pts.slice(from), w * 5.5, w * 0.85);
    ctx.restore();
  }

  show(v) { this.el.hud.classList.toggle('hidden', !v); }

  update(g, dt) {
    const el = this.el, P = g.playerPos();
    el.day.textContent = Math.min(7, g.save.done + 1);
    el.pesos.textContent = '$' + g.save.pesos;
    el.passFill.style.width = Math.min(100, (g.save.pesos / (g.passage || 6500)) * 100) + '%';
    el.district.textContent = this.districtName;
    this.announceDistrict(g, dt);
    this.promptT = this.promptSet ? 0.15 : Math.max(0, (this.promptT || 0) - dt);             // (a moment's grace: no blinking at the edge of where it can be done)
    el.prompt.classList.toggle('on', this.promptT > 0);
    this.promptSet = false;
    this.nav?.update(dt, P);
    this.lastG = g;
    this.routeInfo();
    // the two canvas dials redraw 30 times a second (the gauge only while driving): the screen is smooth, the 2D work is halved
    this.hudT = (this.hudT ?? 1) + dt;
    if (this.hudT >= 1 / 30) {
      this.drawMini(g, P, this.hudT);
      const car = g.player.inCar;
      if (car) this.drawGauge(car);
      if (this.gaugeCar !== !!car) (this.gaugeEl ??= $('gauge')).classList.toggle('off', !car); // on foot the speedometer fades away
      this.gaugeCar = !!car; this.hudT = 0;
    }
  }

  /** "next checkpoint 640 m · 1 min" beside the minimap: the player's next mark, or else the mission objective. */
  routeInfo() {
    const nav = this.nav, el = this.el.route; if (!el) return;
    const marked = !!nav && nav.marks.length > 0, goal = !marked && nav?.guide;
    el.classList.toggle('hidden', !marked && !goal);
    if (!marked && !goal) { this.routeText = ''; return; }
    const text = marked
      ? `<b>1</b> ${Navigator.fmt(nav.remaining)} <small>≈ ${Navigator.eta(nav.remaining)}</small>${nav.marks.length > 1 ? `<span>${nav.marks.length} marks · ${Navigator.fmt(nav.total)}</span>` : ''}`
      : `<b class="obj">★</b> ${Navigator.fmt(goal.length)} <small>≈ ${Navigator.eta(goal.length)}</small><span>objective</span>`;
    if (text !== this.routeText) { this.routeText = text; el.innerHTML = text; }
  }

  /** The line at the bottom: a key and what it does (or a sign, ★ or !, and what is the matter). Called every frame it is to stand there; it fades when the calls stop. down: that key is held. */
  prompt(key, text, down = false) {
    const h = `${key ? `<b${/^[★!]$/.test(key) ? ' class="sign"' : ''}>${key}</b>` : ''}<span>${text}</span>`;
    if (h !== this.promptHTML) this.el.prompt.innerHTML = this.promptHTML = h;
    this.el.prompt.classList.toggle('down', down); this.promptSet = true;
  }

  mission(i, title) {
    this.el.card.classList.toggle('hidden', i < 0);
    if (i >= 0) { this.el.num.textContent = ROMAN[i]; this.el.title.textContent = title; this.el.timer.textContent = ''; this.el.extra.innerHTML = ''; }
  }
  objective(es, en) { this.el.obj.textContent = es; this.el.objEn.textContent = en; }
  missionExtra(html, timer) {
    if (this.el.extra.innerHTML !== html) this.el.extra.innerHTML = html;
    if (timer === null || timer === undefined) this.el.timer.textContent = '';
    else { const s = Math.max(0, Math.ceil(timer)); this.el.timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; this.el.timer.classList.toggle('warn', s < 20); }
  }

  /** The name of a quarter across the top of the screen for a few seconds when the player walks or drives into it (and when the game begins). */
  announceDistrict(g, dt) {
    const name = this.districtName;
    if (!name || g.state !== 'play') return;
    if (name !== this.cand) { this.cand = name; this.candT = 0; }   // (it has to hold for a moment: on a border the nearest quarter flips)
    this.candT += dt;
    if (this.candT < 1 || name === this.bannerShown) return;
    this.bannerShown = name;
    let el = this.bannerEl;
    if (!el) {
      const st = document.createElement('style');
      st.textContent = '#district-banner { position: fixed; top: 14%; left: 0; right: 0; text-align: center; pointer-events: none; z-index: 6; opacity: 0; transition: opacity .9s ease; color: #f5e6bf; font: 700 34px Oswald, sans-serif; letter-spacing: 12px; text-shadow: 0 2px 10px rgba(0,0,0,.7); }'
        + '#district-banner small { display: block; margin-top: 4px; font: 400 13px "Special Elite", serif; letter-spacing: 4px; color: #e0c27a; }'
        + '#district-banner.on { opacity: 1; }';
      document.head.append(st);
      el = this.bannerEl = document.createElement('div'); el.id = 'district-banner'; document.body.append(el);
    }
    el.innerHTML = `${name}<small>HAVANA · JULY 1970</small>`;
    el.classList.add('on'); clearTimeout(this.bannerT); this.bannerT = setTimeout(() => el.classList.remove('on'), 3600);
  }

  /** A short message on the side. With notifications turned off only the red warnings (and `force`: answers to a key the player pressed) are shown. */
  toast(es, en = '', red = false, force = false) {
    if (!red && !force && !store.get('hudToasts')) return;
    const d = document.createElement('div'); d.className = 'toast' + (red ? ' red' : '');
    d.innerHTML = `${es}${en ? `<small>${en}</small>` : ''}`;
    this.el.toasts.appendChild(d);
    setTimeout(() => d.remove(), 2600);
    while (this.el.toasts.children.length > 4) this.el.toasts.firstChild.remove();
  }

  /**
   * What the police can see, on the minimap: a cone ahead of every unit (red: after you, amber: searching, blue: on its beat), the area they search while they
   * have lost you, and a witness who is calling them (a ringing dot: he can still be stopped). The cones are the ones they really look with (wantedconfig.js SIGHT).
   */
  drawPolice(ctx, to, m, phi, R, g) {
    const W = g.wanted, cone = (x0, z0, heading, S, color) => {
      const [x, y] = to(x0, z0), r = (W.level ? S.range : S.calm) * m; if (!r || Math.hypot(x - R, y - R) > R + r) return;
      const a = heading === null ? 0 : Math.PI / 2 - heading + phi, h = heading === null ? Math.PI : Math.acos(S.cos);   // (a heading runs from +z towards +x; the map's y is z)
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${color},${heading === null ? 0.18 : 0.32})`); gr.addColorStop(1, `rgba(${color},.04)`);
      ctx.fillStyle = gr; ctx.beginPath(); if (heading !== null) ctx.moveTo(x, y); ctx.arc(x, y, r, a - h, a + h); ctx.closePath(); ctx.fill();
    };
    if (W.level && W.state === 'search') {
      const [x, y] = to(W.known.x, W.known.z);
      ctx.fillStyle = 'rgba(217,130,43,.12)'; ctx.strokeStyle = 'rgba(242,193,78,.55)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.arc(x, y, W.radius * m, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    }
    const col = (s) => (s === 'pursue' || s === 'chase' || s === 'block' ? '200,16,46' : s === 'search' ? '242,160,60' : '90,130,220');
    for (const u of g.police.cops) cone(u.car.x, u.car.z, u.car.heading, u.car.army ? SIGHT.army : SIGHT.car, col(u.state));
    for (const o of g.combat.officers.list) if (o.mode !== 'down') cone(o.x, o.z, o.heading, o.soldier ? SIGHT.soldier : SIGHT.officer, col(o.mode));
    for (const h of g.response.helis) if (h.mode === 'hunt') {
      const [x, y] = to(h.x, h.z); cone(h.x, h.z, null, SIGHT.heli, col(W.state === 'search' ? 'search' : 'pursue'));
      if (Math.hypot(x - R, y - R) > R + 8) continue;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y + 5); ctx.moveTo(x + 5, y - 5); ctx.lineTo(x - 5, y + 5); ctx.stroke();
    }
    for (const c of W.calls) for (const w of c.who || []) {
      if (w.away) continue;
      const [x, y] = to(w.p.x, w.p.z), k = (W.time * 1.6) % 1;
      ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill();
      ctx.strokeStyle = `rgba(255,226,122,${1 - k})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 4 + k * 9, 0, 7); ctx.stroke();
    }
  }

  drawMini(g, P, dt = 0.016) {
    // the faster the car, the further the minimap looks ahead (about 120 m across on foot, about 210 m at 30 m/s)
    const car = g.player.inCar, want = (0.9 - Math.min(1, (car ? Math.abs(car.vF) : 0) / 30) * 0.4) * store.get('miniZoom') / 100; // (and the minimap zoom setting)
    this.zoom = (this.zoom ?? want) + (want - (this.zoom ?? want)) * Math.min(1, dt * 1.6);
    const north = store.get('miniRotate') === 'north'; // the orientation setting: turning with the camera, or north always up
    const ctx = this.mini, R = 110, m = this.zoom, phi = north ? 0 : g.rig.yaw - Math.PI, gps = store.get('gps');
    ctx.save(); ctx.clearRect(0, 0, 220, 220);
    ctx.beginPath(); ctx.arc(R, R, R - 4, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = this.island ? `rgb(${RADAR.deep})` : '#7fb0ac'; ctx.fillRect(0, 0, 220, 220);
    if (this.island) this.drawIslandMini(ctx, P, phi, m, R, g);
    else { ctx.save(); ctx.translate(R, R); ctx.rotate(phi); ctx.scale(m, m); ctx.translate(-P.x, -P.z); const r = R / m + 20; this.drawPlan(ctx, MS, P.x - r, P.z - r, P.x + r, P.z + r); ctx.restore(); }
    const cos = Math.cos(phi), sin = Math.sin(phi);
    const to = (x, z) => { const dx = (x - P.x) * m, dz = (z - P.z) * m; return [R + dx * cos - dz * sin, R + dx * sin + dz * cos]; };
    if (!this.island) this.drawLabels(ctx, to, 0.8, R); // (the radar carries symbols, not words)
    this.drawPins(ctx, to, 0.8, R, g);   // the hospital, the gun shop and El Capitolio, each its own colour
    if (gps) this.drawGoalRoute(ctx, to, P, 5); // the way to the next mark, or to the mission objective (unless the GPS route is turned off)
    for (const h of g.hideouts.list) { // hideouts, pinned to the rim when far away
      let [x, y] = to(h.x, h.z); const dx = x - R, dy = y - R, dd = Math.hypot(dx, dy);
      if (dd > R - 12) { if (!g.wanted.level) continue; x = R + (dx / dd) * (R - 12); y = R + (dy / dd) * (R - 12); }
      refuge(ctx, x, y, 7);
    }
    this.drawPolice(ctx, to, m, phi, R, g);
    for (const o of g.combat.officers.list) { // police on foot
      if (o.mode === 'down') continue;
      const [x, y] = to(o.x, o.z);
      ctx.fillStyle = o.mode === 'chase' ? '#c8102e' : o.mode === 'search' ? '#d9822b' : '#1f4f9a';
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
    for (const cop of g.police.cops) {
      const [x, y] = to(cop.car.x, cop.car.z);
      if (Math.hypot(x - R, y - R) > R + 60) continue;
      ctx.fillStyle = cop.state === 'pursue' || cop.state === 'block' ? '#c8102e' : cop.state === 'search' ? '#d9822b' : '#1f4f9a';
      ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    const tg = g.missions.target;
    if (tg) {
      let [x, y] = to(tg[0], tg[1]); const dx = x - R, dy = y - R, dd = Math.hypot(dx, dy);
      if (dd > R - 14) { x = R + (dx / dd) * (R - 14); y = R + (dy / dd) * (R - 14); }
      ctx.fillStyle = g.missions.active ? '#c8102e' : '#d9a441'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2;
      star(ctx, x, y, 8); ctx.fill(); ctx.stroke();
    }
    (this.nav?.marks || []).forEach((mk, i) => { // the player's marks, pinned to the rim when far away
      let [x, y] = to(mk.x, mk.z); const dx = x - R, dy = y - R, dd = Math.hypot(dx, dy);
      if (dd > R - 14) { x = R + (dx / dd) * (R - 14); y = R + (dy / dd) * (R - 14); }
      pin(ctx, x, y, i + 1, 0.8, i === 0);
    });
    // a little shade towards the rim, and a warm print tone
    const vg = ctx.createRadialGradient(R, R, R * 0.6, R, R, R - 2); vg.addColorStop(0, 'rgba(18,12,8,0)'); vg.addColorStop(1, 'rgba(18,12,8,.4)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, 220, 220); ctx.fillStyle = 'rgba(217,164,65,.05)'; ctx.fillRect(0, 0, 220, 220);
    ctx.restore();
    // the N on the rim stays on the side where north is
    const nEl = (this.northEl ??= document.querySelector('#minimap-wrap .north'));
    if (nEl) nEl.style.transform = `translate(${(92 + 91.5 * Math.sin(phi)).toFixed(1)}px, ${(92 - 91.5 * Math.cos(phi)).toFixed(1)}px)`;
    // player arrow, with a soft cone ahead of it: where the player is facing
    const a = north ? P.heading - Math.PI : P.heading - g.rig.yaw;
    ctx.save(); ctx.translate(R, R); ctx.rotate(-a);
    const cone = ctx.createRadialGradient(0, 0, 8, 0, 0, 64); cone.addColorStop(0, 'rgba(255,255,255,.42)'); cone.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 64, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  drawGauge(car) {
    const ctx = this.gauge, c = 105; ctx.setTransform(2.4, 0, 0, 2.4, 0, 0); ctx.clearRect(0, 0, 210, 210);
    if (!car) return;
    // quiet: a faint dark face with a thin brass rim, the speed round the outside, the revs as a thin arc inside, the gear and km/h in the middle
    const TAU = Math.PI * 2, arc = (r, a0, a1) => { ctx.beginPath(); ctx.arc(c, c, r, a0, a1); };
    const face = ctx.createRadialGradient(c, c, 30, c, c, 100); face.addColorStop(0, 'rgba(12,8,5,.5)'); face.addColorStop(1, 'rgba(12,8,5,.26)');
    ctx.fillStyle = face; arc(100, 0, TAU); ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(217,164,65,.7)'; arc(99, 0, TAU); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 3;
    // speed scale (outer)
    const mph = store.get('units') === 'imperial', top = mph ? 120 : 180; // the units setting: a 0-120 mph dial, or 0-180 km/h
    const ang = (v) => ((135 + (v / top) * 270) * Math.PI) / 180;
    ctx.font = '600 11px Oswald, sans-serif';
    for (let v = 0; v <= top; v += 10) {
      const a = ang(v), major = v % 20 === 0;
      ctx.strokeStyle = major ? 'rgba(240,220,174,.9)' : 'rgba(217,164,65,.55)'; ctx.fillStyle = 'rgba(240,220,174,.85)';
      ctx.lineWidth = major ? 1.8 : 1;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * (major ? 83 : 87), c + Math.sin(a) * (major ? 83 : 87)); ctx.lineTo(c + Math.cos(a) * 93, c + Math.sin(a) * 93); ctx.stroke();
      if (major) ctx.fillText(v, c + Math.cos(a) * 72, c + Math.sin(a) * 72);
    }
    // revs (inner): a thin arc over 240 degrees, lit up to the engine's speed; its last eighth is the red zone
    const s = car.spec, rpm = Math.max(0, car.rpm), frac = Math.min(1.02, rpm / s.redline), f = Math.min(1, frac);
    const R = 50, A0 = (150 * Math.PI) / 180, SPAN = (240 * Math.PI) / 180, RED = 7 / 8;
    ctx.shadowBlur = 0; ctx.lineWidth = 4; ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(240,220,174,.14)'; arc(R, A0, A0 + SPAN * RED); ctx.stroke();
    ctx.strokeStyle = 'rgba(238,74,95,.3)'; arc(R, A0 + SPAN * RED, A0 + SPAN); ctx.stroke();
    if (f > 0) { ctx.strokeStyle = '#f2c14e'; arc(R, A0, A0 + SPAN * Math.min(f, RED)); ctx.stroke(); }
    if (f > RED) { ctx.strokeStyle = '#ee4a5f'; arc(R, A0 + SPAN * RED, A0 + SPAN * f); ctx.stroke(); }
    // gear (red when it is time to shift up)
    const g = car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : String(car.gear);
    const shiftNow = !car.auto && car.gear > 0 && car.gear < car.box.gears && car.rpm > car.box.upAt(1) && car.pull > 0;   // (where a driver in a hurry changes up)
    ctx.shadowBlur = 3;
    ctx.fillStyle = shiftNow ? '#ff6a5a' : car.pull > 0 ? '#f6e3b4' : 'rgba(246,227,180,.4)'; ctx.font = '700 30px Oswald, sans-serif'; ctx.fillText(g, c, c - 4);
    ctx.fillStyle = 'rgba(217,164,65,.9)'; ctx.font = '600 8.5px Oswald, sans-serif';
    ctx.fillText(car.auto ? 'AUTOMATIC' : 'MANUAL', c, c + 20);
    ctx.fillText('RPM ×1000', c, c - 33);
    const kmh = Math.abs(car.vF) * (mph ? 2.23694 : 3.6); // (in the chosen units)
    ctx.fillStyle = '#f6e3b4'; ctx.font = '700 20px Oswald, sans-serif'; ctx.fillText(Math.round(kmh), c, c + 50);
    ctx.fillStyle = 'rgba(217,164,65,.9)'; ctx.font = '600 8.5px Oswald, sans-serif'; ctx.fillText(mph ? 'MPH' : 'KM/H', c, c + 65);
    ctx.shadowBlur = 0;
    // damage
    const hp = Math.max(0, car.health / 100);
    ctx.fillStyle = 'rgba(240,220,174,.16)'; ctx.fillRect(c - 26, c + 76, 52, 2.5);
    ctx.fillStyle = hp < 0.35 ? '#ee4a5f' : '#a9d47c'; ctx.fillRect(c - 26, c + 76, 52 * Math.min(1, hp), 2.5);
    // speed needle
    const a = ang(Math.min(top * 1.03, kmh));
    ctx.lineCap = 'round'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 3;
    ctx.strokeStyle = '#ee4a5f'; ctx.lineWidth = 2.4; ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 60, c + Math.sin(a) * 60); ctx.lineTo(c + Math.cos(a) * 93, c + Math.sin(a) * 93); ctx.stroke();
    ctx.shadowBlur = 0; ctx.lineCap = 'butt';
  }

  // ================================================================ the city plan (M)
  /** Mouse and buttons on the plan: drag to move, wheel to zoom, click to place a mark, click a mark (or right-click) to take it away. */
  listenMap() {
    const cv = $('bigmap-canvas');
    let drag = null;
    const px = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; };
    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      cv.setPointerCapture(e.pointerId);
      drag = { sx: e.clientX, sy: e.clientY, cx: this.view.cx, cz: this.view.cz, moved: false };
    });
    cv.addEventListener('pointermove', (e) => {
      this.cursor = px(e);
      if (drag) {
        const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
        if (!drag.moved && Math.hypot(dx, dy) > 5) { drag.moved = true; cv.style.cursor = 'grabbing'; }
        if (drag.moved) { const r = cv.getBoundingClientRect(), f = cv.width / r.width / this.view.k; this.view.cx = drag.cx - dx * f; this.view.cz = drag.cz - dy * f; this.clampView(); }
      } else cv.style.cursor = this.nav && this.markAt(this.cursor) >= 0 ? 'pointer' : 'crosshair';
      this.redraw();
    });
    cv.addEventListener('pointerup', (e) => {
      if (!drag || e.button !== 0) return;
      const moved = drag.moved; drag = null; cv.style.cursor = 'crosshair';
      if (moved || !this.nav) return;
      const at = px(e), i = this.markAt(at);
      if (i >= 0) this.nav.remove(i); else if (!this.nav.add(...this.inv(...at))) this.mapMsg('8 MARKS ALREADY · click a mark to take it away');
      this.afterMarks();
    });
    cv.addEventListener('pointerleave', () => { this.cursor = null; this.redraw(); });
    cv.addEventListener('contextmenu', (e) => { // right-click takes a mark away
      e.preventDefault();
      const i = this.nav ? this.markAt(px(e)) : -1;
      if (i >= 0) { this.nav.remove(i); this.afterMarks(); }
    });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const [sx, sy] = px(e), [wx, wz] = this.inv(sx, sy), v = this.view, k = Math.min(ZOOM_MAX, Math.max(this.fitK() * 0.85, v.k * Math.exp(-e.deltaY * 0.0015)));
      v.cx = wx - (sx - cv.width / 2) / k; v.cz = wz - (sy - cv.height / 2) / k; v.k = k; this.clampView(); this.redraw();
    }, { passive: false });
    $('bigmap').addEventListener('click', (e) => {
      const act = e.target.closest('button')?.dataset.act; if (!act) return;
      if (act === 'me') this.centerOnPlayer(); else if (act === 'fit') this.fitAll(); else if (act === 'clear') { this.nav?.clear(); this.afterMarks(); }
      this.redraw();
    });
    addEventListener('resize', () => this.redraw());
  }

  /** Keys while the plan is open: X clears the marks, SPACE centres on the player, + and - zoom. */
  mapKeys(I) {
    if (I.pressed('KeyX')) { this.nav?.clear(); this.afterMarks(); }
    if (I.pressed('Space')) this.centerOnPlayer();
    if (I.pressed('KeyF')) this.fitAll();
    const z = I.pressed('Equal') || I.pressed('NumpadAdd') ? 1.35 : I.pressed('Minus') || I.pressed('NumpadSubtract') ? 1 / 1.35 : 0;
    if (z) { this.view.k = Math.min(ZOOM_MAX, Math.max(this.fitK() * 0.85, this.view.k * z)); this.clampView(); }
    if (I.pressed('Space') || I.pressed('KeyX') || I.pressed('KeyF') || z) this.redraw();
  }

  /** A short message on the plan itself (toasts sit behind the plan's dimmed backdrop). */
  mapMsg(text) {
    const el = $('map-msg'); if (!el) return;
    el.textContent = text; clearTimeout(this.msgT); this.msgT = setTimeout(() => { el.textContent = ''; }, 2600);
  }
  afterMarks() { if (this.nav && this.lastG) { this.nav.compute(this.lastG.playerPos()); } this.redraw(); }

  plan() { return this.island ? ISLAND_PLAN : CITY_PLAN; }
  fitK() { const cv = $('bigmap-canvas'), P = this.plan(); return Math.min(cv.width / (P.x1 - P.x0), cv.height / (P.z1 - P.z0)); }
  fitAll() { const P = this.plan(); this.view = { cx: (P.x0 + P.x1) / 2, cz: (P.z0 + P.z1) / 2, k: this.fitK() }; }
  centerOnPlayer() { const P = this.lastG.playerPos(); this.view = { cx: P.x, cz: P.z, k: Math.max(this.fitK() * 2.6, Math.min(this.view?.k || 0, ZOOM_MAX) ) }; this.clampView(); }
  clampView() { const v = this.view, P = this.plan(); v.cx = Math.min(P.x1, Math.max(P.x0, v.cx)); v.cz = Math.min(P.z1, Math.max(P.z0, v.cz)); }
  /** Screen → world on the plan. */
  inv(sx, sy) { const cv = $('bigmap-canvas'), v = this.view; return [v.cx + (sx - cv.width / 2) / v.k, v.cz + (sy - cv.height / 2) / v.k]; }
  /** The mark under a screen point, or -1. */
  markAt([sx, sy]) { const v = this.view, [x, z] = this.inv(sx, sy); return this.nav ? this.nav.find(x, z, 16 / v.k) : -1; }
  redraw() { if (this.raf || $('bigmap').classList.contains('hidden')) return; this.raf = requestAnimationFrame(() => { this.raf = 0; if (this.lastG) this.drawBigMap($('bigmap-canvas'), this.lastG); }); }

  /** Called when the plan opens. */
  openMap(canvas, g) {
    this.lastG = g;
    this.sizeMap(canvas);
    this.nav?.compute(g.playerPos());
    if (!this.view) this.fitAll(); else { this.view.k = Math.max(this.view.k, this.fitK() * 0.85); this.clampView(); }
    this.drawBigMap(canvas, g);
  }
  sizeMap(canvas) { canvas.width = Math.round(Math.min(innerWidth * 0.9, 1560)); canvas.height = Math.round(Math.max(280, innerHeight - 236)); }

  /** The city plan: the printed map, the route, the marks, and everything on it. */
  drawBigMap(canvas, g) {
    this.lastG = g;
    if (canvas.width !== Math.round(Math.min(innerWidth * 0.9, 1560)) || canvas.height !== Math.round(Math.max(280, innerHeight - 236))) this.sizeMap(canvas);
    const W = canvas.width, H = canvas.height, ctx = canvas.getContext('2d'), v = this.view, k = v.k;
    const to = (x, z) => [W / 2 + (x - v.cx) * k, H / 2 + (z - v.cz) * k];
    ctx.imageSmoothingQuality = 'high';
    const atlas = !!this.island; // the island map is drawn from the live world (atlas.js): terrain, blocks, streets, highways, bridges, rails, marks
    const cityA = atlas ? 0 : 1;
    const vx0 = v.cx - W / 2 / k, vz0 = v.cz - H / 2 / k, vx1 = v.cx + W / 2 / k, vz1 = v.cz + H / 2 / k;
    if (atlas) {
      ctx.fillStyle = `rgb(${ATLAS.deep})`; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-v.cx, -v.cz);
      drawWorld(ctx, g, k, { x0: vx0, z0: vz0, x1: vx1, z1: vz1 }, ATLAS, { minStreet: 0.9, minAvenue: 1.5 }); ctx.restore();
      drawAtlasLabels(ctx, g, to, k, W, H);
    } else { ctx.fillStyle = '#7fb0ac'; ctx.fillRect(0, 0, W, H); }
    if (cityA > 0) { // the printed plan of every quarter and town, as sharp as the zoom needs
      ctx.save(); ctx.globalAlpha = cityA; ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-v.cx, -v.cz);
      this.drawPlan(ctx, k <= 0.55 ? 0.6 : k <= 1.6 ? MS : MSB, vx0, vz0, vx1, vz1); ctx.restore();
    }
    if (!atlas && this.island && k > 0.2) { // the highways and bridges drawn crisp over the printed island
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-v.cx, -v.cz); this.drawHighways(ctx, vx0, vz0, vx1, vz1, k); ctx.restore();
    }
    const zoom = Math.min(1.7, Math.max(0.95, 0.95 + 0.4 * Math.log2(k / this.fitK()))), P = g.playerPos();
    if (cityA > 0.5) { this.drawLabels(ctx, to, zoom, 0); this.drawPois(ctx, to, 1.3 + (zoom - 0.95) * 0.5, 0); }
    this.drawRoute(ctx, to, k < 0.3 ? 3 : 5);
    this.drawPins(ctx, to, 1.25, 0, g, true, W, H);
    this.drawGoalRoute(ctx, to, P, k < 0.3 ? 3 : 5, true); // with no marks: the way to the mission objective
    // scale bar: the length of 100, 200 or 500 metres, whichever fits
    const metres = [50, 100, 200, 500, 1000, 2000, 5000].find((m) => m * k > 90) || 5000, bar = metres * k;
    // the map is aged towards its edges
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.72); vg.addColorStop(0, 'rgba(27,19,12,0)'); vg.addColorStop(1, 'rgba(27,19,12,.42)');
    if (!atlas) { ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); }
    ctx.fillStyle = 'rgba(27,19,12,.9)'; ctx.fillRect(14, H - 50, bar + 20, 38); ctx.strokeStyle = '#8a6a2e'; ctx.lineWidth = 2; ctx.strokeRect(14, H - 50, bar + 20, 38);
    ctx.fillStyle = '#f2c14e'; ctx.fillRect(24, H - 26, bar, 5); ctx.fillRect(24, H - 32, 2, 17); ctx.fillRect(24 + bar - 2, H - 32, 2, 17);
    ctx.fillStyle = '#f0dcae'; ctx.font = '700 13px Oswald, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(metres >= 1000 ? `${metres / 1000} km` : `${metres} m`, 24, H - 36);
    // compass rose on a brass-edged leather disc
    ctx.save(); ctx.translate(W - 56, H - 66);
    ctx.fillStyle = 'rgba(27,19,12,.9)'; ctx.beginPath(); ctx.arc(0, 0, 44, 0, 7); ctx.fill(); ctx.strokeStyle = '#8a6a2e'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = '#1b130c'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -27); ctx.lineTo(6, 0); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fillStyle = i === 3 ? '#ee4a5f' : '#d9a441'; ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = '#f2c14e'; ctx.font = '700 13px Oswald, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', 0, -36); ctx.restore();
    // the gold or red mission star, the police, the green hideouts
    const tg = g.missions.target;
    if (tg) { const [x, y] = to(...tg); ctx.fillStyle = g.missions.active ? '#c8102e' : '#d9a441'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2; star(ctx, x, y, 13); ctx.fill(); ctx.stroke(); }
    for (const cop of g.police.cops) { const [x, y] = to(cop.car.x, cop.car.z); ctx.fillStyle = '#1f4f9a'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); }
    for (const h of g.hideouts.list) refuge(ctx, ...to(h.x, h.z), 8);
    // the player: an arrow that points the way they face
    const [px, py] = to(P.x, P.z);
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI - P.heading);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.font = '700 12px Oswald, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#1c1a16'; ctx.strokeStyle = 'rgba(246,238,216,.95)'; ctx.lineWidth = 3;
    ctx.strokeText('YOU', px + 13, py + 16); ctx.fillText('YOU', px + 13, py + 16);
    // the marks, with the length of the way to each
    const nav = this.nav, hover = this.cursor && nav ? this.markAt(this.cursor) : -1;
    (nav?.marks || []).forEach((m, i) => {
      const [x, y] = to(m.x, m.z); pin(ctx, x, y, i + 1, hover === i ? 1.55 : 1.3, i === 0);
      const leg = nav.legs[i]; if (!leg) return;
      const text = `${Navigator.fmt(leg.length)} · ${Navigator.eta(leg.length)}${hover === i ? '  ✕ remove' : ''}`;
      ctx.font = '700 12px Oswald, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(text).width + 12;
      ctx.fillStyle = 'rgba(28,26,22,.88)'; ctx.fillRect(x + 12, y - 36, w, 20); ctx.fillStyle = '#efe3c6'; ctx.fillText(text, x + 18, y - 26);
    });
    // header line: the route in numbers
    if (this.el.mapRoute) {
      const n = nav?.marks.length || 0;
      this.el.mapRoute.innerHTML = !n && nav?.guide ? `OBJECTIVE <b>${Navigator.fmt(nav.guide.length)}</b> · ${Navigator.eta(nav.guide.length)} by car · click the plan to put down a mark of your own` : n ?`NEXT MARK <b>${Navigator.fmt(nav.remaining)}</b> · ${Navigator.eta(nav.remaining)} by car${n > 1 ? ` · ALL ${n} <b>${Navigator.fmt(nav.total)}</b>` : ''}` : 'click the plan to put down a mark: the shortest route appears';
    }
  }
}

/**
 * A route (world points) cut down to what is still ahead of `P`: the player is projected onto the first few segments and the line starts there.
 * `walkIn` is true when the player is off the street (more than 3 m from it), so the first step is the walk onto the street.
 */
function trimRoute(pts, P) {
  let bi = 0, bd = Infinity, bx = pts[0][0], bz = pts[0][1];
  for (let i = 0; i < Math.min(pts.length - 1, 8); i++) {
    const [ax, az] = pts[i], ex = pts[i + 1][0] - ax, ez = pts[i + 1][1] - az, l2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((P.x - ax) * ex + (P.z - az) * ez) / l2)), px = ax + ex * t, pz = az + ez * t, d = (px - P.x) ** 2 + (pz - P.z) ** 2;
    if (d < bd) { bd = d; bi = i; bx = px; bz = pz; }
  }
  const walkIn = bd > 9, out = [[P.x, P.z]];
  if (walkIn) out.push([bx, bz]);
  out.push(...pts.slice(bi + 1));
  return { pts: out, walkIn };
}

/** Small arrowheads along a screen-space line, pointing the way it runs. */
function chevrons(ctx, pts, gap, s) {
  ctx.save(); ctx.lineJoin = ctx.lineCap = 'round'; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.6, s * 0.45);
  let next = gap * 0.5, drawn = 0;
  for (let i = 1; i < pts.length && drawn < 300; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 0.5) continue;
    const ang = Math.atan2(y1 - y0, x1 - x0);
    for (; next < len; next += gap, drawn++) {
      ctx.save(); ctx.translate(x0 + ((x1 - x0) * next) / len, y0 + ((y1 - y0) * next) / len); ctx.rotate(ang);
      ctx.beginPath(); ctx.moveTo(-s * 0.6, -s); ctx.lineTo(s * 0.6, 0); ctx.lineTo(-s * 0.6, s); ctx.stroke(); ctx.restore();
    }
    next -= len;
  }
  ctx.restore();
}

/** Green house: a hideout. */
function refuge(ctx, x, y, r) {
  ctx.fillStyle = '#2f8a43'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y - r * 0.1); ctx.lineTo(x + r * 0.7, y - r * 0.1);
  ctx.lineTo(x + r * 0.7, y + r * 0.8); ctx.lineTo(x - r * 0.7, y + r * 0.8); ctx.lineTo(x - r * 0.7, y - r * 0.1); ctx.lineTo(x - r, y - r * 0.1);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath();
}

/** A map pin with its number; the next checkpoint is bright blue, the later ones a duller blue. */
function pin(ctx, x, y, n, k, next = false) {
  ctx.fillStyle = next ? '#2f6fd0' : '#5d83c4'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - 9 * k, y - 10 * k, x - 9 * k, y - 22 * k, x, y - 22 * k); ctx.bezierCurveTo(x + 9 * k, y - 22 * k, x + 9 * k, y - 10 * k, x, y); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(11 * k)}px Oswald, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), x, y - 14 * k);
}
