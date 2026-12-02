// 1970s HUD: paper mission card, suspicion "eye", printed-city minimap, cream speedometer.
import { BOUNDS } from './world.js';
import { MAP_TINT } from './city.js';
import { ROMAN } from './util.js';
import { OX, OZ, GW, GH, SCALE, K, MARKS } from './islandData.js';

const $ = (id) => document.getElementById(id);
const MS = 1.5; // map canvas px per metre
// What the city plan (M) shows, and how far it is turned: the Malecón runs about 14° off east-west, as on the real plan of Havana.
const PLAN = { x0: -440, x1: 480, z0: -380, z1: 320, turn: 0 }; // north is up, as on the map of Havana the plan follows

export class HUD {
  constructor(city, island) {
    this.island = island || null;
    this.el = {
      hud: $('hud'), tier: $('susp-tier'), tierEn: $('susp-en'), fill: $('susp-fill'), susp: $('suspicion'),
      card: $('mission-card'), num: $('mc-num'), title: $('mc-title'), obj: $('mc-obj'), objEn: $('mc-obj-en'),
      extra: $('mc-extra'), timer: $('mc-timer'), day: $('day'), pesos: $('pesos'), district: $('district'),
      prompt: $('prompt'), toasts: $('toasts'),
    };
    this.mini = $('minimap').getContext('2d');
    this.gauge = $('gauge').getContext('2d');
    this.map = this.renderMap(city);
    this.promptSet = false;
    this.marks = []; // waypoints the player puts on the plan
    const cv = $('bigmap-canvas');
    cv.addEventListener('click', (e) => {
      if (!this.inv) return;
      const r = cv.getBoundingClientRect(), [x, z] = this.inv((e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height));
      const i = this.marks.findIndex((m) => Math.hypot(m.x - x, m.z - z) < 14 / this.bigK);
      if (i >= 0) this.marks.splice(i, 1); else if (this.marks.length < 8) this.marks.push({ x, z });
      this.toggleBig(cv, this.lastG, this.bigMode || 'city');
    });
    const keys = document.querySelector('#bigmap .keys'); if (keys) keys.innerHTML += ' &nbsp; <b>CLICK</b> place / remove a mark';
  }

  renderMap(city) {
    const W = (BOUNDS.maxX - BOUNDS.minX + 60) * MS, H = (BOUNDS.maxZ - BOUNDS.minZ + 60) * MS;
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const X = (x) => (x - BOUNDS.minX + 30) * MS, Z = (z) => (z - BOUNDS.minZ + 30) * MS;
    // sea with engraved hatching
    if (!this.island) {
      g.fillStyle = '#7fb0ac'; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(40,80,90,.18)'; g.lineWidth = 2;
      for (let y = 0; y < H; y += 10) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    }
    city.extras?.paint(g, X, Z, MS); // far shore, river, La Punta
    // land, then every street as a cream ribbon with a thin outline, then the blocks
    g.lineCap = 'butt';
    for (const [pass, color, extra] of [[0, 'rgba(60,45,30,.55)', 1.6], [1, '#f6eed8', 0]]) {
      g.strokeStyle = color;
      for (const rd of city.roads || []) { g.lineWidth = (rd.w + extra) * MS; g.beginPath(); g.moveTo(X(rd.ax), Z(rd.az)); g.lineTo(X(rd.bx), Z(rd.bz)); g.stroke(); }
    }
    for (const b of city.blocks) {
      const open = b.kind === 'plaza' || b.kind === 'monument';
      g.fillStyle = open ? '#c9d3a3' : '#e4d6b4';
      g.beginPath(); b.poly.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(60,45,30,.35)'; g.lineWidth = 1.5; g.stroke();
    }    for (const b of city.buildings) {
      g.fillStyle = MAP_TINT[b.style] || '#cbb994';
      g.strokeStyle = 'rgba(50,35,25,.45)'; g.lineWidth = 1;
      g.beginPath();
      if (b.poly) { b.poly.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); }
      else g.rect(X(b.x0), Z(b.z0), (b.x1 - b.x0) * MS, (b.z1 - b.z0) * MS);
      g.fill(); g.stroke();
    }
    g.fillStyle = 'rgba(70,110,60,.55)';
    for (const [x, z] of city.trees) { g.beginPath(); g.arc(X(x), Z(z), 2.4, 0, 7); g.fill(); }
    this.X = X; this.Z = Z; this.labels = city.labels; this.pois = city.pois || [];
    return c;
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
    ctx.save(); ctx.translate(R, R); ctx.rotate(phi); ctx.scale(m, m);
    ctx.drawImage(this.islandBase, OX - P.x, OZ - P.z, GW * SCALE, GH * SCALE);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass ? '#f6eed8' : 'rgba(60,45,30,.65)';
      for (const r of this.island.roads) {
        ctx.lineWidth = r.w + (pass ? 0 : 3); ctx.beginPath(); let on = false;
        for (let i = 0; i < r.pts.length; i += 2) {
          const p = r.pts[i], dx = p[0] - P.x, dz = p[1] - P.z;
          if (Math.abs(dx) > 200 || Math.abs(dz) > 200) { on = false; continue; }
          if (on) ctx.lineTo(dx, dz); else { ctx.moveTo(dx, dz); on = true; }
        }
        ctx.stroke();
      }
    }
    ctx.restore();
    const cos = Math.cos(phi), sin = Math.sin(phi), CAT = { red: '#c8102e', gold: '#d99a14', teal: '#0d8f93' };
    for (const [, kp, , cat] of MARKS) {
      const [wx, wz] = K(...kp), dx = (wx - P.x) * m, dz = (wz - P.z) * m, x = R + dx * cos - dz * sin, y = R + dx * sin + dz * cos;
      if (Math.hypot(x - R, y - R) > R - 8) continue;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); ctx.fillStyle = CAT[cat]; ctx.beginPath(); ctx.arc(x, y, 4.3, 0, 7); ctx.fill();
    }
  }

  /** Whole-island map (M, then T for the Havana street plan): the printed map, with the player on it. */
  drawBigIsland(canvas, g) {
    const W = (canvas.width = innerWidth * 0.86), H = (canvas.height = Math.min(innerHeight * 0.8, (innerWidth * 0.86 * GH) / GW)), ctx = canvas.getContext('2d');
    const k = Math.min(W / (GW * SCALE), H / (GH * SCALE)), ox = (W - GW * SCALE * k) / 2, oy = (H - GH * SCALE * k) / 2;
    ctx.fillStyle = '#0d4f94'; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(this.island.mapImg, ox, oy, GW * SCALE * k, GH * SCALE * k);
    const to = (x, z) => [ox + (x - OX) * k, oy + (z - OZ) * k];
    this.lastG = g; this.bigK = k; this.inv = (sx, sy) => [OX + (sx - ox) / k, OZ + (sy - oy) / k];
    const tg = g.missions.target;
    if (tg) { const [x, y] = to(...tg); ctx.fillStyle = g.missions.active ? '#c8102e' : '#d9a441'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2; star(ctx, x, y, 11); ctx.fill(); ctx.stroke(); }
    const P = g.playerPos(), [px, py] = to(P.x, P.z);
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI - P.heading);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    this.marks.forEach((m, i) => { const [x, y] = to(m.x, m.z); pin(ctx, x, y, i + 1, 1.3); });
  }

  /** M opens the island map from out in the country, the Havana street plan from inside the city; T swaps them. */
  toggleBig(canvas, g, mode) {
    this.bigMode = mode || (this.bigMode === 'island' ? 'city' : 'island');
    const t = document.querySelector('#bigmap .map-title'); if (t) t.textContent = this.bigMode === 'island' ? 'ISLA ROJA · CUBA 1970' : 'CITY PLAN OF HAVANA · 1970';
    if (this.bigMode === 'island') this.drawBigIsland(canvas, g); else this.drawBigMap(canvas, g, true);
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
    el.district.textContent = this.districtName;
    if (!this.promptSet) el.prompt.classList.add('hidden');
    this.promptSet = false;
    this.drawMini(g, P);
    this.drawGauge(g.player.inCar);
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

  drawMini(g, P) {
    const ctx = this.mini, R = 110, m = 0.9, phi = g.rig.yaw - Math.PI;
    ctx.save(); ctx.clearRect(0, 0, 220, 220);
    ctx.beginPath(); ctx.arc(R, R, R - 4, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#7fb0ac'; ctx.fillRect(0, 0, 220, 220);
    if (this.island) this.drawIslandMini(ctx, P, phi, m, R);
    ctx.save(); ctx.translate(R, R); ctx.rotate(phi); ctx.scale(m / MS, m / MS);
    ctx.drawImage(this.map, -this.X(P.x), -this.Z(P.z)); ctx.restore();
    const cos = Math.cos(phi), sin = Math.sin(phi);
    const to = (x, z) => { const dx = (x - P.x) * m, dz = (z - P.z) * m; return [R + dx * cos - dz * sin, R + dx * sin + dz * cos]; };
    this.drawLabels(ctx, to, 0.8, R);
    this.drawPois(ctx, to, 0.8, R);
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
    this.marks.forEach((m, i) => { // the player's marks, pinned to the rim when far away
      let [x, y] = to(m.x, m.z); const dx = x - R, dy = y - R, dd = Math.hypot(dx, dy);
      if (dd > R - 14) { x = R + (dx / dd) * (R - 14); y = R + (dy / dd) * (R - 14); }
      pin(ctx, x, y, i + 1, 0.8);
    });
    ctx.restore();
    // player arrow
    const a = P.heading - g.rig.yaw;
    ctx.save(); ctx.translate(R, R); ctx.rotate(-a);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  drawGauge(car) {
    const ctx = this.gauge, c = 105; ctx.setTransform(2.4, 0, 0, 2.4, 0, 0); ctx.clearRect(0, 0, 210, 210);
    ctx.globalAlpha = car ? 1 : 0.35;
    ctx.fillStyle = '#1c1a16'; ctx.beginPath(); ctx.arc(c, c, 102, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#efe3c6'; ctx.beginPath(); ctx.arc(c, c, 94, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // speed scale (outer)
    const ang = (v) => ((135 + (v / 180) * 270) * Math.PI) / 180;
    ctx.strokeStyle = '#1c1a16'; ctx.fillStyle = '#1c1a16'; ctx.font = '600 12px Oswald, sans-serif';
    for (let v = 0; v <= 180; v += 10) {
      const a = ang(v), major = v % 20 === 0;
      ctx.lineWidth = major ? 2.4 : 1.1;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * (major ? 78 : 82), c + Math.sin(a) * (major ? 78 : 82)); ctx.lineTo(c + Math.cos(a) * 89, c + Math.sin(a) * 89); ctx.stroke();
      if (major) ctx.fillText(v, c + Math.cos(a) * 67, c + Math.sin(a) * 67);
    }
    // rpm arc (inner)
    const s = car ? car.spec : null, rpm = car ? Math.max(0, car.rpm) : 0, red = s ? s.redline : 5000;
    const ra = (x) => ((150 + x * 240) * Math.PI) / 180, R = 48;
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(28,26,22,.15)'; ctx.beginPath(); ctx.arc(c, c, R, ra(0), ra(1)); ctx.stroke();
    ctx.strokeStyle = '#c8102e'; ctx.beginPath(); ctx.arc(c, c, R, ra(0.88), ra(1)); ctx.stroke();
    const frac = Math.min(1.02, rpm / red);
    ctx.strokeStyle = frac > 0.88 ? '#c8102e' : '#1c1a16'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(c, c, R, ra(0), ra(Math.max(0.001, frac))); ctx.stroke();
    // gear
    const g = car ? (car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : String(car.gear)) : '-';
    const shiftNow = car && !car.auto && car.gear > 0 && car.gear < s.ratios.length && frac > 0.9;
    ctx.fillStyle = shiftNow ? '#c8102e' : '#1c1a16'; ctx.fillRect(c - 17, c - 22, 34, 36);
    ctx.fillStyle = '#efe3c6'; ctx.font = '700 28px Oswald, sans-serif'; ctx.fillText(g, c, c - 3);
    ctx.fillStyle = '#1c1a16'; ctx.font = '600 9px Oswald, sans-serif';
    ctx.fillText(car ? (car.auto ? 'AUTO' : 'MANUAL') : '', c, c + 24);
    ctx.fillText(`RPM ×1000`, c, c - 34);
    const kmh = car ? Math.abs(car.vF) * 3.6 : 0;
    ctx.font = '700 20px Oswald, sans-serif'; ctx.fillText(Math.round(kmh), c, c + 52);
    ctx.font = '600 9px Oswald, sans-serif'; ctx.fillText('KM/H', c, c + 68);
    // damage
    const hp = car ? car.health / 100 : 1;
    ctx.fillStyle = 'rgba(28,26,22,.2)'; ctx.fillRect(c - 30, c + 76, 60, 5);
    ctx.fillStyle = hp < 0.35 ? '#c8102e' : '#3f6b3a'; ctx.fillRect(c - 30, c + 76, 60 * hp, 5);
    // speed needle
    const a = ang(Math.min(185, kmh));
    ctx.strokeStyle = '#c8102e'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 56, c + Math.sin(a) * 56); ctx.lineTo(c + Math.cos(a) * 90, c + Math.sin(a) * 90); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** Full-screen city plan (M). */
  drawBigMap(canvas, g, forced) {
    if (this.island && !forced) { const P = g.playerPos(), core = P.x > -450 && P.x < 500 && P.z > -400 && P.z < 340; return this.toggleBig(canvas, g, core ? 'city' : 'island'); }
    const W = (canvas.width = innerWidth * 0.8), H = (canvas.height = innerHeight * 0.8), ctx = canvas.getContext('2d');
    const { x0, x1, z0, z1, turn } = PLAN, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, c = Math.cos(turn), s = Math.sin(turn);
    const pw = (x1 - x0) * c + (z1 - z0) * s, ph = (x1 - x0) * s + (z1 - z0) * c; // the turned plan's bounding box, in metres
    const k = Math.min(W / pw, H / ph);                                              // screen px per metre
    ctx.fillStyle = '#7fb0ac'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-turn); ctx.scale(k / MS, k / MS);
    ctx.drawImage(this.map, -this.X(cx), -this.Z(cz)); ctx.restore();
    const to = (x, z) => { const dx = (x - cx) * k, dz = (z - cz) * k; return [W / 2 + dx * c + dz * s, H / 2 - dx * s + dz * c]; };
    this.lastG = g; this.bigK = k;
    this.inv = (sx, sy) => { const a = sx - W / 2, b = sy - H / 2; return [cx + (a * c - b * s) / k, cz + (a * s + b * c) / k]; }; // screen → world, for placing marks
    this.drawLabels(ctx, to, 1.1, 0);
    this.drawPois(ctx, to, 1.4, 0);
    // scale bar
    ctx.fillStyle = '#1c1a16'; ctx.fillRect(24, H - 30, 200 * k, 5); ctx.fillRect(24, H - 36, 2, 17); ctx.fillRect(24 + 200 * k - 2, H - 36, 2, 17);
    ctx.font = '700 13px Oswald, sans-serif'; ctx.textAlign = 'left'; ctx.fillText('200 m', 24, H - 42);
    // compass rose
    ctx.save(); ctx.translate(W - 60, H - 70); ctx.fillStyle = '#c8102e'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(7, 0); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fillStyle = i === 3 ? '#c8102e' : '#efe3c6'; ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = '#1c1a16'; ctx.font = '700 14px Oswald, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('N', 0, -40); ctx.restore();
    const tg = g.missions.target;
    if (tg) { const [x, y] = to(...tg); ctx.fillStyle = g.missions.active ? '#c8102e' : '#d9a441'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2; star(ctx, x, y, 12); ctx.fill(); ctx.stroke(); }
    for (const cop of g.police.cops) { const [x, y] = to(cop.car.x, cop.car.z); ctx.fillStyle = '#1f4f9a'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); }
    for (const h of g.hideouts.list) refuge(ctx, ...to(h.x, h.z), 8);
    const P = g.playerPos(), [px, py] = to(P.x, P.z);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, 7, 0, 7); ctx.fill(); ctx.stroke();
    this.marks.forEach((m, i) => { const [x, y] = to(m.x, m.z); pin(ctx, x, y, i + 1, 1.3); const d = Math.round(Math.hypot(m.x - P.x, m.z - P.z)); ctx.fillStyle = '#1c1a16'; ctx.font = '700 12px Oswald, sans-serif'; ctx.textAlign = 'left'; ctx.fillText(` m`, x + 12, y - 4); });
  }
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

/** A blue map pin with its number. */
function pin(ctx, x, y, n, k) {
  ctx.fillStyle = '#2f6fd0'; ctx.strokeStyle = '#1c1a16'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - 9 * k, y - 10 * k, x - 9 * k, y - 22 * k, x, y - 22 * k); ctx.bezierCurveTo(x + 9 * k, y - 22 * k, x + 9 * k, y - 10 * k, x, y); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(11 * k)}px Oswald, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), x, y - 14 * k);
}
