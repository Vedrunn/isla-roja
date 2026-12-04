// 1970s HUD: paper mission card, printed-city minimap, cream speedometer, and the city plan (M): drag to move it, wheel to zoom,
// click to put down numbered checkpoints, and the shortest way along the streets to them.
import { BOUNDS } from './world.js';
import { MAP_TINT } from './city.js';
import { ROMAN } from './util.js';
import { OX, OZ, GW, GH, SCALE, K, MARKS } from './islandData.js';
import { Navigator } from './route.js';

const $ = (id) => document.getElementById(id);
const MS = 1.5;   // minimap bitmap: px per metre
const MSB = 3;    // city plan bitmap: px per metre (drawn the first time the plan is opened)
// What the city plan (M) shows. North is up, as on the map of Havana the plan follows.
const CITY_PLAN = { x0: -440, x1: 480, z0: -380, z1: 320 };
const ISLAND_PLAN = { x0: OX, x1: OX + GW * SCALE, z0: OZ, z1: OZ + GH * SCALE };
const ZOOM_MAX = 7; // px per metre on screen at the closest zoom
const TILE = 400;   // metres of the printed plan in one tile (tiles are drawn the first time they are seen, at the zoom's sharpness)

export class HUD {
  constructor(city, island) {
    this.island = island || null;
    this.city = city;
    this.el = {
      hud: $('hud'), tier: $('susp-tier'), tierEn: $('susp-en'), fill: $('susp-fill'), susp: $('suspicion'),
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
   * The minimap's bezel, drawn once on #minimap-bezel (232 css px, at twice the resolution): dark leather with stitching, a ring of 36 brass
   * cartridges standing out from it, and a brass lip round the round window. The middle is left clear for the map.
   */
  drawBezel() {
    const cv = $('minimap-bezel'); if (!cv) return;
    const g = cv.getContext('2d'), c = 116, TAU = Math.PI * 2;
    g.scale(cv.width / 232, cv.width / 232);
    const ring = (r0, r1, fill) => { g.beginPath(); g.arc(c, c, r1, 0, TAU); g.arc(c, c, r0, 0, TAU); g.fillStyle = fill; g.fill('evenodd'); };
    const leather = g.createLinearGradient(0, 0, 232, 232); leather.addColorStop(0, '#4a3320'); leather.addColorStop(1, '#1b130c');
    ring(88, 115.5, leather);
    g.save(); g.strokeStyle = 'rgba(217,164,65,.5)'; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.arc(c, c, 101, 0, TAU); g.stroke(); g.restore();
    const N = 36;
    for (let i = 0; i < N; i++) { // cartridges, tips outward
      g.save(); g.translate(c, c); g.rotate((i / N) * TAU);
      const brass = g.createLinearGradient(-3.4, 0, 3.4, 0); [[0, '#8a6120'], [0.4, '#f6dd9a'], [0.75, '#b8862c'], [1, '#6b4a1b']].forEach(([o, col]) => brass.addColorStop(o, col));
      const copper = g.createLinearGradient(-3.4, 0, 3.4, 0); [[0, '#a45a2e'], [0.45, '#f0b07a'], [1, '#7a3e1c']].forEach(([o, col]) => copper.addColorStop(o, col));
      g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 2; g.shadowOffsetY = 1;
      g.fillStyle = brass; g.fillRect(-3.4, -106.5, 6.8, 10.5); g.fillRect(-4.2, -97.5, 8.4, 2.4);
      g.shadowColor = 'transparent'; g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-3.4, -106.5, 6.8, 1.2);
      g.fillStyle = copper; g.beginPath(); g.moveTo(-3.4, -106.5); g.bezierCurveTo(-3.4, -110.5, -1.6, -113.5, 0, -114.8); g.bezierCurveTo(1.6, -113.5, 3.4, -110.5, 3.4, -106.5); g.closePath(); g.fill();
      g.restore();
    }
    const lip = g.createLinearGradient(0, 0, 232, 232); [[0, '#f6dd9a'], [0.5, '#8a6a2e'], [1, '#5a3d12']].forEach(([o, col]) => lip.addColorStop(o, col));
    ring(88.5, 95, lip); ring(88, 89, '#0e0905');
    g.strokeStyle = '#8a6a2e'; g.lineWidth = 1.5; g.beginPath(); g.arc(c, c, 115.2, 0, TAU); g.stroke();
    g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(c, c, 88.5, 0, TAU); g.fill();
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

  /** The island under the minimap: the baked terrain with the highways drawn over it (Havana's own plan is laid on top). */
  drawIslandMini(ctx, P, phi, m, R) {
    if (!this.islandBase) { // the terrain colours under a thin cream veil, like a printed map
      const c = document.createElement('canvas'); c.width = GW; c.height = GH; const g = c.getContext('2d');
      g.drawImage(this.island.colorImg, 0, 0); g.fillStyle = 'rgba(246,238,216,.2)'; g.fillRect(0, 0, GW, GH); this.islandBase = c;
    }
    ctx.save(); ctx.translate(R, R); ctx.rotate(phi); ctx.scale(m, m); ctx.translate(-P.x, -P.z);
    ctx.drawImage(this.islandBase, OX, OZ, GW * SCALE, GH * SCALE);
    const r = R / m + 20;
    this.drawPlan(ctx, MS, P.x - r, P.z - r, P.x + r, P.z + r); // the streets, blocks and houses of whatever town is here
    this.drawHighways(ctx, P.x - r, P.z - r, P.x + r, P.z + r, m);
    ctx.restore();
    const cos = Math.cos(phi), sin = Math.sin(phi), CAT = { red: '#c8102e', gold: '#d99a14', teal: '#0d8f93' };
    for (const [, kp, , cat] of MARKS) {
      const [wx, wz] = K(...kp), dx = (wx - P.x) * m, dz = (wz - P.z) * m, x = R + dx * cos - dz * sin, y = R + dx * sin + dz * cos;
      if (Math.hypot(x - R, y - R) > R - 8) continue;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); ctx.fillStyle = CAT[cat]; ctx.beginPath(); ctx.arc(x, y, 4.3, 0, 7); ctx.fill();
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
    const s = g.susp, el = this.el, P = g.playerPos();
    el.fill.style.width = s.value + '%';
    const t = s.tier;
    if (el.tier.textContent !== t.es) { el.tier.textContent = t.es; el.tierEn.textContent = t.en; }
    el.susp.className = `tier-${Math.min(4, Math.floor(s.value / 25))}${s.rising > 0 ? ' rising' : ''}${g.copInfo.seeing ? ' seen' : ''}`;
    el.day.textContent = Math.min(7, g.save.done + 1);
    el.pesos.textContent = '$' + g.save.pesos;
    el.passFill.style.width = Math.min(100, (g.save.pesos / (g.passage || 6500)) * 100) + '%';
    el.district.textContent = this.districtName;
    if (!this.promptSet) el.prompt.classList.add('hidden');
    this.promptSet = false;
    this.nav?.update(dt, P);
    this.lastG = g;
    this.routeInfo();
    // the two canvas dials redraw 30 times a second (the gauge only while driving): the screen is smooth, the 2D work is halved
    this.hudT = (this.hudT ?? 1) + dt;
    if (this.hudT >= 1 / 30) {
      this.drawMini(g, P, this.hudT);
      const car = g.player.inCar;
      if (car || this.gaugeCar !== !!car) this.drawGauge(car);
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

  prompt(key, text) { this.el.prompt.innerHTML = `<b>${key}</b> ${text}`; this.el.prompt.classList.remove('hidden'); this.promptSet = true; }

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

  toast(es, en = '', red = false) {
    const d = document.createElement('div'); d.className = 'toast' + (red ? ' red' : '');
    d.innerHTML = `${es}${en ? `<small>${en}</small>` : ''}`;
    this.el.toasts.appendChild(d);
    setTimeout(() => d.remove(), 2600);
    while (this.el.toasts.children.length > 4) this.el.toasts.firstChild.remove();
  }

  drawMini(g, P, dt = 0.016) {
    // the faster the car, the further the minimap looks ahead (about 120 m across on foot, about 210 m at 30 m/s)
    const car = g.player.inCar, want = 0.9 - Math.min(1, (car ? Math.abs(car.vF) : 0) / 30) * 0.4;
    this.zoom = (this.zoom ?? want) + (want - (this.zoom ?? want)) * Math.min(1, dt * 1.6);
    const ctx = this.mini, R = 110, m = this.zoom, phi = g.rig.yaw - Math.PI;
    ctx.save(); ctx.clearRect(0, 0, 220, 220);
    ctx.beginPath(); ctx.arc(R, R, R - 4, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#7fb0ac'; ctx.fillRect(0, 0, 220, 220);
    if (this.island) this.drawIslandMini(ctx, P, phi, m, R);
    else { ctx.save(); ctx.translate(R, R); ctx.rotate(phi); ctx.scale(m, m); ctx.translate(-P.x, -P.z); const r = R / m + 20; this.drawPlan(ctx, MS, P.x - r, P.z - r, P.x + r, P.z + r); ctx.restore(); }
    const cos = Math.cos(phi), sin = Math.sin(phi);
    const to = (x, z) => { const dx = (x - P.x) * m, dz = (z - P.z) * m; return [R + dx * cos - dz * sin, R + dx * sin + dz * cos]; };
    this.drawLabels(ctx, to, 0.8, R);
    this.drawPois(ctx, to, 0.8, R);
    this.drawGoalRoute(ctx, to, P, 5); // the way to the next mark, or to the mission objective
    for (const h of g.hideouts.list) { // hideouts, pinned to the rim when far away
      let [x, y] = to(h.x, h.z); const dx = x - R, dy = y - R, dd = Math.hypot(dx, dy);
      if (dd > R - 12) { if (g.susp.value < 50) continue; x = R + (dx / dd) * (R - 12); y = R + (dy / dd) * (R - 12); }
      refuge(ctx, x, y, 7);
    }
    for (const o of g.combat.officers.list) { // police on foot
      if (o.mode === 'down') continue;
      const [x, y] = to(o.x, o.z);
      ctx.fillStyle = o.mode === 'chase' ? '#c8102e' : '#1f4f9a';
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
    for (const cop of g.police.cops) {
      const [x, y] = to(cop.car.x, cop.car.z);
      if (Math.hypot(x - R, y - R) > R + 60) continue;
      ctx.fillStyle = cop.state === 'pursue' ? 'rgba(200,16,46,.18)' : 'rgba(40,70,160,.13)';
      ctx.beginPath(); ctx.arc(x, y, 55 * m, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cop.state === 'pursue' ? '#c8102e' : '#1f4f9a';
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
    // aged and shaded towards the rim, like the leather round it
    const vg = ctx.createRadialGradient(R, R, R * 0.5, R, R, R - 2); vg.addColorStop(0, 'rgba(27,19,12,0)'); vg.addColorStop(1, 'rgba(27,19,12,.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, 220, 220); ctx.fillStyle = 'rgba(217,164,65,.06)'; ctx.fillRect(0, 0, 220, 220);
    ctx.restore();
    // the N on the bezel stays on the side where north is
    const north = (this.northEl ??= document.querySelector('#minimap-wrap .north'));
    if (north) north.style.transform = `translate(${(92 + 102 * Math.sin(phi)).toFixed(1)}px, ${(92 - 102 * Math.cos(phi)).toFixed(1)}px)`;
    // player arrow, with a soft cone ahead of it: where the player is facing
    const a = P.heading - g.rig.yaw;
    ctx.save(); ctx.translate(R, R); ctx.rotate(-a);
    const cone = ctx.createRadialGradient(0, 0, 8, 0, 0, 64); cone.addColorStop(0, 'rgba(255,255,255,.42)'); cone.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 64, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  drawGauge(car) {
    const ctx = this.gauge, c = 105; ctx.setTransform(2.4, 0, 0, 2.4, 0, 0); ctx.clearRect(0, 0, 210, 210);
    // leather-and-brass: a brass bezel, a dark face, and the revs drawn as a ring of cartridges that light up
    ctx.globalAlpha = car ? 1 : 0.4;
    ctx.fillStyle = '#0e0905'; ctx.beginPath(); ctx.arc(c, c, 103, 0, Math.PI * 2); ctx.fill();
    const lip = ctx.createLinearGradient(0, 0, 210, 210); [[0, '#f6dd9a'], [0.5, '#8a6a2e'], [1, '#5a3d12']].forEach(([o, col]) => lip.addColorStop(o, col));
    ctx.strokeStyle = lip; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(c, c, 98, 0, Math.PI * 2); ctx.stroke();
    const face = ctx.createRadialGradient(c, c - 24, 6, c, c, 95); face.addColorStop(0, '#3a2a1c'); face.addColorStop(1, '#150e08');
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(c, c, 95, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // speed scale (outer)
    const ang = (v) => ((135 + (v / 180) * 270) * Math.PI) / 180;
    ctx.font = '600 12px Oswald, sans-serif';
    for (let v = 0; v <= 180; v += 10) {
      const a = ang(v), major = v % 20 === 0;
      ctx.strokeStyle = major ? '#f0dcae' : '#8a6a2e'; ctx.fillStyle = '#f0dcae';
      ctx.lineWidth = major ? 2.4 : 1.1;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * (major ? 78 : 82), c + Math.sin(a) * (major ? 78 : 82)); ctx.lineTo(c + Math.cos(a) * 89, c + Math.sin(a) * 89); ctx.stroke();
      if (major) ctx.fillText(v, c + Math.cos(a) * 67, c + Math.sin(a) * 67);
    }
    // revs (inner): 24 cartridges round 240 degrees, lit up to the engine's speed; the last three are the red zone
    const s = car ? car.spec : null, rpm = car ? Math.max(0, car.rpm) : 0, red = s ? s.redline : 5000;
    const frac = Math.min(1.02, rpm / red), R = 48, SEG = 24;
    for (let i = 0; i < SEG; i++) {
      const a = ((150 + ((i + 0.5) / SEG) * 240) * Math.PI) / 180, lit = (i + 0.5) / SEG <= frac, hot = i >= SEG - 3;
      ctx.save(); ctx.translate(c + Math.cos(a) * R, c + Math.sin(a) * R); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = lit ? (hot ? '#ee4a5f' : '#f2c14e') : hot ? '#4a1a20' : '#3a2a18';
      ctx.fillRect(-2.4, -6, 4.8, 12);
      ctx.fillStyle = lit ? (hot ? '#a30e24' : '#b8862c') : 'rgba(0,0,0,.35)'; ctx.fillRect(-2.4, 3, 4.8, 3);
      ctx.restore();
    }
    // gear
    const g = car ? (car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : String(car.gear)) : '-';
    const shiftNow = car && !car.auto && car.gear > 0 && car.gear < s.ratios.length && frac > 0.9;
    const plate = ctx.createLinearGradient(0, c - 22, 0, c + 14); plate.addColorStop(0, shiftNow ? '#ee4a5f' : '#f6dd9a'); plate.addColorStop(1, shiftNow ? '#a30e24' : '#b8862c');
    ctx.fillStyle = plate; ctx.fillRect(c - 17, c - 22, 34, 36);
    ctx.strokeStyle = '#0e0905'; ctx.lineWidth = 1.5; ctx.strokeRect(c - 17, c - 22, 34, 36);
    ctx.fillStyle = shiftNow ? '#fff3d0' : '#1b130c'; ctx.font = '700 28px Oswald, sans-serif'; ctx.fillText(g, c, c - 3);
    ctx.fillStyle = '#d9a441'; ctx.font = '600 9px Oswald, sans-serif';
    ctx.fillText(car ? (car.auto ? 'AUTO' : 'MANUAL') : '', c, c + 24);
    ctx.fillText(`RPM ×1000`, c, c - 34);
    const kmh = car ? Math.abs(car.vF) * 3.6 : 0;
    ctx.fillStyle = '#f0dcae'; ctx.font = '700 20px Oswald, sans-serif'; ctx.fillText(Math.round(kmh), c, c + 52);
    ctx.fillStyle = '#d9a441'; ctx.font = '600 9px Oswald, sans-serif'; ctx.fillText('KM/H', c, c + 68);
    // damage
    const hp = car ? car.health / 100 : 1;
    ctx.fillStyle = 'rgba(240,220,174,.16)'; ctx.fillRect(c - 30, c + 76, 60, 5);
    ctx.fillStyle = hp < 0.35 ? '#ee4a5f' : '#9ad06b'; ctx.fillRect(c - 30, c + 76, 60 * hp, 5);
    // speed needle
    const a = ang(Math.min(185, kmh));
    ctx.lineCap = 'round'; ctx.strokeStyle = '#0e0905'; ctx.lineWidth = 5.5; ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 58, c + Math.sin(a) * 58); ctx.lineTo(c + Math.cos(a) * 90, c + Math.sin(a) * 90); ctx.stroke();
    ctx.strokeStyle = '#ee4a5f'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 58, c + Math.sin(a) * 58); ctx.lineTo(c + Math.cos(a) * 90, c + Math.sin(a) * 90); ctx.stroke(); ctx.lineCap = 'butt';
    ctx.globalAlpha = 1;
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
    const cityA = this.island ? Math.min(1, Math.max(0, (k - 0.16) / 0.3)) : 1; // the Havana plan appears as the island map zooms in on the city
    if (this.island) {
      ctx.fillStyle = '#0d4f94'; ctx.fillRect(0, 0, W, H);
      const [ix, iz] = to(OX, OZ); ctx.drawImage(this.island.mapImg, ix, iz, GW * SCALE * k, GH * SCALE * k);
    } else { ctx.fillStyle = '#7fb0ac'; ctx.fillRect(0, 0, W, H); }
    const vx0 = v.cx - W / 2 / k, vz0 = v.cz - H / 2 / k, vx1 = v.cx + W / 2 / k, vz1 = v.cz + H / 2 / k;
    if (cityA > 0) { // the printed plan of every quarter and town, as sharp as the zoom needs
      ctx.save(); ctx.globalAlpha = cityA; ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-v.cx, -v.cz);
      this.drawPlan(ctx, k <= 0.55 ? 0.6 : k <= 1.6 ? MS : MSB, vx0, vz0, vx1, vz1); ctx.restore();
    }
    if (this.island && k > 0.2) { // the highways and bridges drawn crisp over the printed island
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-v.cx, -v.cz); this.drawHighways(ctx, vx0, vz0, vx1, vz1, k); ctx.restore();
    }
    const zoom = Math.min(1.7, Math.max(0.95, 0.95 + 0.4 * Math.log2(k / this.fitK()))), P = g.playerPos();
    if (cityA > 0.5) { this.drawLabels(ctx, to, zoom, 0); this.drawPois(ctx, to, 1.3 + (zoom - 0.95) * 0.5, 0); }
    this.drawRoute(ctx, to, k < 0.3 ? 3 : 5);
    this.drawGoalRoute(ctx, to, P, k < 0.3 ? 3 : 5, true); // with no marks: the way to the mission objective
    // scale bar: the length of 100, 200 or 500 metres, whichever fits
    const metres = [50, 100, 200, 500, 1000, 2000, 5000].find((m) => m * k > 90) || 5000, bar = metres * k;
    // the map is aged towards its edges, like the leather it sits in
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.72); vg.addColorStop(0, 'rgba(27,19,12,0)'); vg.addColorStop(1, 'rgba(27,19,12,.42)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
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
