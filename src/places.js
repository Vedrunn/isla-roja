// Places you can use: the Calixto García hospital (you wake up here when you die, and can have wounds treated)
// and the "El Cazador" gun shop (weapons and ammunition for cash). Also the cash itself.
import * as THREE from 'three';
import { dist, clamp } from './util.js';
import { toWorld } from './world.js';
import { ground } from './ground.js';
import { lawnMaterial } from './grass.js';
import { gunIcon, statBars, GUN_CSS } from './gunicons.js';

export const START_CASH = 600;
const BILL = 50;     // what the hospital charges for taking you in
const TREAT = 25;    // what it costs to have wounds treated

// What the gun shop sells: [weapon id, price, rounds per box, price of a box]
const STOCK = [
  ['pistol', 0, 12, 12], ['revolver', 140, 10, 20], ['smg', 320, 50, 45], ['shotgun', 210, 8, 16], ['rifle', 480, 30, 42], ['sniper', 650, 5, 35],
];

const DESC = {
  pistol: 'Beretta M70, 7.65 mm. Worn bluing, walnut grips. Light, quick and dependable: your first gun.',
  revolver: 'Mauser C96, the broomhandle. Ten rounds from a clip on top, slow and heavy, but every bullet counts.',
  smg: "The Chicago typewriter. Sprays a whole street, from a car too.",
  shotgun: 'Remington 31, pump-action, walnut and worn steel. Eight pellets a shot: terrible up close for the other fellow.',
  rifle: 'Soviet assault rifle. Loud, rugged, fully automatic, long reach.',
  sniper: 'Kar98k, a scoped bolt-action Mauser. Hold the right mouse button to look through it.',
};

const CSS = GUN_CSS + `
#cash { margin: 3px 10px 0; font-size: 16px; letter-spacing: 1px; color: #b9e4a4; display: flex; align-items: baseline; gap: 6px; }
#cash::before { content: 'CASH'; font-size: 10px; letter-spacing: 3px; color: var(--cream); opacity: .75; }
#cash.flash { color: #fff; }
#shop { background: rgba(20,14,10,.74); }
.shop-card { width: min(1040px, 96vw); max-height: 94vh; overflow: auto; background: var(--paper); color: var(--ink); padding: 22px 28px 16px; box-shadow: 10px 10px 0 rgba(0,0,0,.45); border-top: 14px solid var(--red); }
.shop-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 20px; padding-bottom: 8px; margin-bottom: 14px; border-bottom: 2px solid var(--ink); }
.shop-card h3 { font-size: 34px; letter-spacing: 3px; line-height: 1; }
.shop-card .sub { font-family: var(--type); opacity: .6; margin-top: 4px; }
.shop-card .cash { font-size: 26px; letter-spacing: 2px; color: #2d6b2d; white-space: nowrap; }
.shop-card .cash small { display: block; font: 11px var(--type); letter-spacing: 0; color: var(--ink); opacity: .55; text-align: right; }
.shop-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
@media (max-width: 880px) { .shop-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 580px) { .shop-grid { grid-template-columns: 1fr; } }
.gcard { position: relative; display: flex; flex-direction: column; gap: 7px; padding: 10px 12px 12px; background: #f3e9cf; border: 2px solid var(--ink); box-shadow: 3px 3px 0 rgba(0,0,0,.22); }
.gcard.owned { background: #e6ecd2; }
.gcard .top { display: flex; align-items: center; gap: 8px; }
.gcard .n { background: var(--red); color: var(--cream); font-weight: 700; font-size: 15px; padding: 0 8px; }
.gcard .gname { font-size: 20px; font-weight: 700; letter-spacing: 2px; }
.gcard .tag { margin-left: auto; font: 11px var(--type); letter-spacing: 1px; padding: 1px 6px; border: 1px solid currentColor; opacity: .75; }
.gcard.owned .tag { color: #2d6b2d; opacity: 1; }
.gcard .pic { height: 92px; padding: 4px 6px; color: var(--ink); --gun-wood: #8a5a2c; --gun-dark: #f3e9cf; background: radial-gradient(ellipse at 50% 55%, rgba(255,255,255,.75), rgba(28,26,22,.12) 80%); border: 1px solid rgba(28,26,22,.25); }
.gcard .pic img { filter: drop-shadow(0 4px 3px rgba(0,0,0,.35)); }
.gcard.owned .pic { --gun-dark: #e6ecd2; }
.gcard .desc { font: 12px/1.35 var(--type); opacity: .75; min-height: 32px; }
.gcard .stats { color: var(--red); }
.gcard .have { font: 12px var(--type); opacity: .8; min-height: 16px; }
.gcard button { font: 600 15px var(--display); letter-spacing: 2px; padding: 6px 10px; background: var(--ink); color: var(--cream); border: 2px solid var(--ink); cursor: pointer; }
.gcard button:hover:not(:disabled) { background: var(--red); border-color: var(--red); }
.gcard button:disabled { opacity: .35; cursor: default; }
.shop-card .keys b { color: var(--cream); }
.shop-card .keys .leave { font: 600 14px var(--display); letter-spacing: 2px; padding: 2px 12px; background: var(--red); color: var(--cream); border: 0; cursor: pointer; margin-left: 8px; }
`;
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** A wall of windows: cols × rows panes on a plain wall. */
function wallTexture(cols, rows, wall, win, frame) {
  return canvasTexture(64 * cols, 64 * rows, (g, w, h) => {
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    const cw = w / cols, ch = h / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = i * cw + cw * 0.2, y = j * ch + ch * 0.2, ww = cw * 0.6, hh = ch * 0.56;
      g.fillStyle = frame; g.fillRect(x - 3, y - 3, ww + 6, hh + 6);
      g.fillStyle = win; g.fillRect(x, y, ww, hh);
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x, y, ww * 0.4, hh);
    }
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, h - 5, w, 5);
  });
}
function signTexture(w, h, bg, fg, lines, size) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((t, i) => { g.font = `700 ${size[i]}px Oswald, Impact, sans-serif`; g.fillText(t, w / 2, (h * (i + 1)) / (lines.length + 1) + 2); });
  });
}
function crossTexture() {
  return canvasTexture(128, 128, (g) => {
    g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#c8102e';
    g.fillRect(48, 16, 32, 96); g.fillRect(16, 48, 96, 32);
  });
}

export class Places {
  constructor(g) {
    this.g = g; this.t = 0; this.near = null; this.shopOpen = false; this.pending = 0; this.pendingT = 0;
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    this.cashEl = document.createElement('div'); this.cashEl.id = 'cash';
    document.getElementById('status').append(this.cashEl);
    this.buildShopUI();
    this.spots = [];
    const blocks = g.city.blocks;
    const hospital = blocks.find((b) => b.kind === 'hospital'), shop = blocks.find((b) => b.kind === 'gunshop');
    if (hospital) this.hospital = this.buildHospital(hospital);
    if (shop) this.shop = this.buildShop(shop);
    this.update(0);
  }

  get cash() { return this.g.save.cash; }
  set cash(v) { this.g.save.cash = Math.max(0, Math.round(v)); }

  /** Money in your pocket from a victim or a job. Small amounts are added up into one message. */
  earn(amount) {
    amount = Math.round(amount); if (amount < 1) return;
    this.cash += amount; this.pending += amount; this.pendingT = 0.8;
  }
  drop(x, z, base) { this.earn(base * (0.6 + Math.random() * 0.8)); }

  // ---------------------------------------------------------------- buildings
  /** Marker on the ground: a ring and a pillar of light with a label. */
  marker(x, z, color, text) {
    const g = this.g;
    const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    const edge = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.1, 36).rotateX(-Math.PI / 2), edge); const gy = ground.y(x, z); ring.position.set(x, gy + 0.3, z);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 3, 36, 1, true), glow); pillar.position.set(x, gy + 1.5, z);
    const tex = canvasTexture(256, 72, (c, w, h) => {
      c.fillStyle = 'rgba(28,26,22,.9)'; c.fillRect(0, 0, w, h); c.strokeStyle = '#efe3c6'; c.lineWidth = 5; c.strokeRect(4, 4, w - 8, h - 8);
      c.fillStyle = '#efe3c6'; c.font = '700 34px Oswald, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 2);
    });
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex })); label.scale.set(5.6, 1.6, 1); label.position.set(x, gy + 4.4, z);
    g.scene.add(ring, pillar, label);
    return { glow, ring, pillar };
  }

  box(x0, z0, x1, z1, y0, y1, side, top = '#bdb8aa') {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), [side, side, M(top), M('#6b655a'), side, side]);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; this.root.add(m);
    return m;
  }
  /** Buildings are made in the block's own frame (origin at its centre, turned like its streets). */
  begin(b) { this.F = b; this.root = new THREE.Group(); this.root.position.set(b.cx, b.y || 0, b.cz); this.root.rotation.y = b.a; this.g.scene.add(this.root); }
  world(x, z) { return toWorld(this.F, x, z); }
  col(x0, z0, x1, z1, h) { const [cx, cz] = this.world((x0 + x1) / 2, (z0 + z1) / 2); this.g.grid.add({ cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: this.F.a, h: h + (this.F.y || 0) }); }
  solid(x0, z0, x1, z1, y0, y1, side, top) { this.box(x0, z0, x1, z1, y0, y1, side, top); this.col(x0, z0, x1, z1, y1); }
  wall(x0, z0, x1, z1, y0, y1, wallColor, winColor = '#27414a', frame = '#efe9d8') {
    const w = x1 - x0, d = z1 - z0, h = y1 - y0;
    const faceTex = (len) => wallTexture(Math.max(2, Math.round(len / 3.2)), Math.max(1, Math.round(h / 3.6)), wallColor, winColor, frame);
    const m = (len) => new THREE.MeshStandardMaterial({ map: faceTex(len), roughness: 0.85 });
    const sx = m(d), sz = m(w), roof = M('#a9a395');
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [sx, sx, roof, roof, sz, sz]);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); mesh.castShadow = mesh.receiveShadow = true; this.root.add(mesh);
    this.col(x0, z0, x1, z1, y1 + 0.4);
    const poly = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => this.world(x, z));
    this.g.city.buildings.push({ x0: Math.min(...poly.map((p) => p[0])), x1: Math.max(...poly.map((p) => p[0])), z0: Math.min(...poly.map((p) => p[1])), z1: Math.max(...poly.map((p) => p[1])), poly, style: 'vedado', h: y1 });
  }
  plane(w, h, tex, x, y, z, ry = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = ry; this.root.add(m); return m;
  }

  /** The hospital fills a whole Vedado block: a tall middle block with two wings, a porch facing the street and a red cross. */
  buildHospital(b) {
    this.begin(b);
    const R = { x0: -b.hw + 2.6, z0: -b.hd + 2.6, x1: b.hw - 2.6, z1: b.hd - 2.6 }, cx = 0;
    const white = '#e9e5d8';
    this.wall(R.x0 + 2, R.z0 + 1, R.x1 - 2, R.z0 + 14, 0, 24, white);
    this.wall(R.x0 + 2, R.z0 + 14, R.x0 + 12, R.z1 - 2, 0, 19, '#e2ded0');
    this.wall(R.x1 - 12, R.z0 + 14, R.x1 - 2, R.z1 - 2, 0, 19, '#e2ded0');
    // grass court and the porch
    const gw = R.x1 - R.x0 - 26, gd = R.z1 - R.z0 - 29, gz = (R.z0 + 14 + R.z1 - 2) / 2;
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd).rotateX(-Math.PI / 2), lawnMaterial()); // the lawn of the grass scan (grass.js)
    grass.position.set(cx, 0.17, gz); grass.receiveShadow = true; this.root.add(grass);
    { const [wx, wz] = this.world(cx, gz); this.g.city.grass?.addLawn({ cx: wx, cz: wz, hx: gw / 2, hz: gd / 2, a: this.F.a, y: (this.F.y || 0) + 0.17 }); } // and its blades
    this.solid(cx - 4.2, R.z0 + 14, cx + 4.2, R.z0 + 19.5, 0, 4.2, M('#d8d3c4'));
    for (const x of [cx - 3.6, cx + 3.6]) this.solid(x - 0.3, R.z0 + 19, x + 0.3, R.z0 + 19.6, 0, 4.2, M('#f2eee4'));
    this.plane(7, 7, crossTexture(), cx, 15.5, R.z0 + 14.06);
    this.plane(14, 3.4, signTexture(512, 128, '#f4f1e8', '#c8102e', ['HOSPITAL', 'CALIXTO GARCÍA'], [54, 26]), cx, 9, R.z0 + 14.06);
    const roofSign = this.plane(16, 3, signTexture(512, 96, '#c8102e', '#f4f1e8', ['HOSPITAL'], [60]), cx, 26.6, R.z0 + 7.5);
    const [lx, lz] = this.world(cx, (R.z0 + R.z1) / 2);
    this.g.city.labels.push({ text: 'HOSPITAL', x: lx, z: lz, kind: 'poi' });
    // an ambulance at the kerb
    const [dx, dz] = this.world(cx, R.z0 + 23), [sx, sz] = this.world(cx, R.z0 + 24.2), [px, pz] = this.world(cx, R.z0 + 8);
    this.spots.push({ id: 'hospital', x: dx, z: dz, r: 3.4, ...this.marker(dx, dz, '#ff2d6f', 'HOSPITAL') });
    this.g.city.pois = [...(this.g.city.pois || []), { x: px, z: pz, icon: 'cross' }];
    return { x: sx, z: sz, heading: b.a };
  }

  buildShop(b) {
    this.begin(b);
    const R = { x0: -b.hw + 2.6, z0: -b.hd + 2.6, x1: b.hw - 2.6, z1: b.hd - 2.6 }, cx = 0;
    this.wall(R.x0, R.z0, R.x1, R.z1 - 1.5, 0, 7.6, '#7a3b2a', '#1f2a2e', '#e8d9b8');
    // awning over the door, a shop sign and crossed-rifle board
    const awn = new THREE.Mesh(new THREE.BoxGeometry(R.x1 - R.x0 - 1, 0.2, 2.6), new THREE.MeshStandardMaterial({ map: canvasTexture(128, 32, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#efe3c6' : '#c8102e'; g.fillRect(i * 16, 0, 16, 32); } }) }));
    awn.position.set(cx, 3.3, R.z1 - 2.7); awn.rotation.x = 0.28; awn.castShadow = true; this.root.add(awn);
    this.plane(9.4, 2.4, signTexture(512, 128, '#1c1a16', '#d9a441', ['ARMERÍA', 'EL CAZADOR · 1948'], [56, 24]), cx, 5.9, R.z1 - 1.46);
    for (const x of [-3.4, 3.4]) this.solid(cx + x - 0.12, R.z1 - 1.9, cx + x + 0.12, R.z1 - 1.66, 0, 3.4, M('#2d2f2c')); // awning posts
    const [lx, lz] = this.world(cx, (R.z0 + R.z1) / 2), [dx, dz] = this.world(cx, R.z1 + 0.2);
    this.g.city.labels.push({ text: 'ARMERÍA', x: lx, z: lz, kind: 'poi' });
    this.spots.push({ id: 'shop', x: dx, z: dz, r: 3.2, ...this.marker(dx, dz, '#ff8a00', 'ARMERÍA') });
    this.g.city.pois = [...(this.g.city.pois || []), { x: lx, z: lz, icon: 'gun' }];
    return { x: dx, z: dz };
  }

  // ---------------------------------------------------------------- the shop window
  buildShopUI() {
    const el = document.createElement('div'); el.id = 'shop'; el.className = 'screen hidden';
    el.innerHTML = `<div class="shop-card"><div class="shop-head"><div><h3>ARMERÍA EL CAZADOR</h3><div class="sub">Caza, pesca y defensa personal · se habla inglés</div></div><div class="cash"></div></div>
      <div class="shop-grid"></div><div class="keys"><b>ESC</b> LEAVE &nbsp; <b>1–6</b> BUY &nbsp; <button class="leave">LEAVE</button></div></div>`;
    document.body.append(el);
    this.shopEl = el; this.listEl = el.querySelector('.shop-grid'); this.shopCash = el.querySelector('.cash');
    this.listEl.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (b && !b.disabled) this.buy(+b.dataset.i);
    });
    el.querySelector('.leave').addEventListener('click', () => this.g.leaveShop());
    el.addEventListener('click', (e) => e.stopPropagation());
  }

  render() {
    const c = this.g.combat;
    this.shopCash.innerHTML = `$${this.cash}<small>CASH IN YOUR POCKET</small>`;
    this.listEl.innerHTML = STOCK.map(([id, price, box, boxPrice], n) => {
      const idx = c.weaponIndex(id), w = c.weapons[idx], owned = c.has(idx), a = c.ammo[idx];
      const full = a.spare + a.clip >= w.spare * 2;
      const action = owned
        ? `<button data-i="${n}" ${this.cash < boxPrice || full ? 'disabled' : ''}>${full ? 'AMMO FULL' : `+${box} ROUNDS · $${boxPrice}`}</button>`
        : `<button data-i="${n}" ${this.cash < price ? 'disabled' : ''}>BUY · $${price}</button>`;
      return `<div class="gcard${owned ? ' owned' : ''}"><div class="top"><span class="n">${n + 1}</span><span class="gname">${w.name}</span><span class="tag">${owned ? 'OWNED' : `$${price}`}</span></div>
        <div class="pic">${gunIcon(id)}</div><div class="desc">${DESC[id] || ''}</div>${statBars(w)}
        <div class="have">${owned ? `${a.clip} in the magazine · ${a.spare} spare rounds` : `${w.clip} rounds a magazine`}</div>${action}</div>`;
    }).join('');
  }
  open() {
    this.shopOpen = true; this.render(); this.g.setState('shop'); document.exitPointerLock?.();
  }
  close() { this.shopOpen = false; this.g.combat.saveArms(); }

  buy(n) {
    const [id, price, box, boxPrice] = STOCK[n], c = this.g.combat, idx = c.weaponIndex(id), w = c.weapons[idx];
    if (!c.has(idx)) {
      if (this.cash < price) return;
      this.cash -= price; c.give(idx); this.g.sound.coin(); this.g.sound.draw();
    } else {
      const a = c.ammo[idx];
      if (this.cash < boxPrice || a.spare + a.clip >= w.spare * 2) return;
      this.cash -= boxPrice; a.spare += box; this.g.sound.coin();
    }
    c.saveArms(); this.render();
  }

  /** Keys while the shop window is open. */
  shopKeys(I) {
    if (I.pressed('Escape') || I.pressed('KeyE')) return false;
    for (let n = 0; n < STOCK.length; n++) if (I.pressed(`Digit${n + 1}`)) this.buy(n);
    return true;
  }

  // ---------------------------------------------------------------- dying and healing
  /** After the WASTED screen: wake up in the hospital, a bill in hand. */
  respawn() {
    const h = this.hospital, bill = Math.min(this.cash, BILL);
    this.cash -= bill;
    this.g.putOnFoot(h.x, h.z, h.heading ?? 0);
    this.g.hud.toast('CALIXTO GARCÍA HOSPITAL', bill ? `They patched you up · bill $${bill}` : 'They patched you up · no charge', false);
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const g = this.g, p = g.player;
    this.t += dt;
    this.cashEl.textContent = `$${Math.round(this.cash)}`;
    if (this.pending && (this.pendingT -= dt) <= 0) { g.hud.toast(`+$${Math.round(this.pending)}`, 'CASH'); this.pending = 0; }
    for (const s of this.spots) {
      const o = 0.14 + Math.sin(this.t * 2.5) * 0.05; s.glow.opacity = o;
      s.ring.rotation.y += dt * 0.6;
    }
    this.near = null;
    if (g.state !== 'play' || p.inCar) return;
    for (const s of this.spots) if (dist(p.x, p.z, s.x, s.z) < s.r) this.near = s;
    if (!this.near) return;
    const hospital = this.near.id === 'hospital';
    if (g.wanted.level >= 2) { g.hud.prompt('!', hospital ? 'THE HOSPITAL IS NOT OPEN TO FUGITIVES' : 'CLOSED: THE POLICE ARE WATCHING'); return; }
    if (hospital) {
      const hurt = g.combat.health < 99;
      g.hud.prompt('E', hurt ? `TREAT WOUNDS · $${TREAT}` : 'HOSPITAL · YOU ARE FINE');
      if (hurt && g.input.pressed('KeyE')) {
        const fee = Math.min(this.cash, TREAT); this.cash -= fee; g.combat.health = 100; g.sound.ding();
        g.hud.toast('TREATED', fee ? `$${fee}` : 'No charge');
      }
    } else {
      g.hud.prompt('E', 'ENTER THE GUN SHOP');
      if (g.input.pressed('KeyE')) this.open();
    }
  }
}

const mats = {};
function M(color) { return (mats[color] ??= new THREE.MeshStandardMaterial({ color, roughness: 0.85 })); }
