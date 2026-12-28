// Day and night. A 24-hour clock (shown at the top left), the sun and the moon crossing the sky, dawn and dusk colours, stars,
// street lamps, lit windows and headlights after dark. The time is kept in the saved game.
//
// A game day lasts DAY_MINUTES of real time (change it with ?daylen=minutes, 0 stops the clock; ?time=21:30 sets the start).
import * as THREE from 'three';
import { clamp } from './util.js';
import { ground } from './ground.js';
import { NIGHT } from './city.js';
import { setCarGlow } from './car.js';
import { setKitGlow, useSceneEnv } from './carkit.js';
import { setInteriorGlow } from './interiors.js';
import { Sky } from './sky.js';
import { lightAir } from './haze.js';
import { fillLamps, fillCars } from './lampfield.js';
import { inShop } from './shops.js';

export const SUNRISE = 6, SUNSET = 20; // Havana in July: a long day
export const START_HOUR = 9;
const DAY_MINUTES = 30;                // (was 48: a day goes by about a third faster)
const DEG = Math.PI / 180;
const SOUTH = 0.35;                    // the sun crosses the sky a little to the south of overhead

// What the world looks like for each height of the sun (in degrees; below zero is under the horizon).
// hor / top: sky at the horizon and overhead. fog: the haze in the distance, air: the light in it round the sun (haze.js). sun: colour and strength of the sun. hs / hg / hi: sky and ground colour and strength of the
// ambient light. moon: strength of the moonlight. lamps: how much of the night's lights are on (lamps, windows, headlights). stars. exp: exposure.
const STOPS = [
  { e: -90, hor: '#0b1330', top: '#03060f', fog: '#232228', air: '#1a2236', sun: '#ff9a50', sunI: 0, hs: '#4a60a6', hg: '#1b1f2e', hi: 1.0, moon: 1.15, lamps: 1, stars: 1, exp: 1.6 },
  { e: -14, hor: '#0b1330', top: '#03060f', fog: '#232228', air: '#1a2236', sun: '#ff9a50', sunI: 0, hs: '#4a60a6', hg: '#1b1f2e', hi: 1.0, moon: 1.15, lamps: 1, stars: 1, exp: 1.6 },
  { e: -7, hor: '#27305f', top: '#0c1634', fog: '#33334a', air: '#3a2228', sun: '#ff8a4a', sunI: 0, hs: '#5c64a8', hg: '#1b1a26', hi: 0.92, moon: 0.95, lamps: 1, stars: 0.7, exp: 1.45 },
  { e: -2, hor: '#b5604a', top: '#2c3868', fog: '#80666a', air: '#a04a2c', sun: '#ff6f3a', sunI: 0.15, hs: '#ff9a7a', hg: '#3d3234', hi: 0.7, moon: 0.28, lamps: 0.9, stars: 0.15, exp: 1.1 },
  { e: 3, hor: '#f0905a', top: '#5f7fb0', fog: '#c49c88', air: '#c06c38', sun: '#ff8f45', sunI: 0.9, hs: '#ffc19a', hg: '#5f4c42', hi: 0.85, moon: 0, lamps: 0.45, stars: 0, exp: 1.06 },
  { e: 12, hor: '#f5c590', top: '#5f93bb', fog: '#c6bcaa', air: '#a07c4c', sun: '#ffc27a', sunI: 1.9, hs: '#ffe3c0', hg: '#6b5a48', hi: 1.0, moon: 0, lamps: 0, stars: 0, exp: 1.05 },
  { e: 40, hor: '#f2d1a0', top: '#5e93b8', fog: '#b4bfc4', air: '#5c5138', sun: '#ffd7a0', sunI: 2.6, hs: '#fff1d6', hg: '#6b5a48', hi: 1.1, moon: 0, lamps: 0, stars: 0, exp: 1.05 },
  { e: 90, hor: '#f2d1a0', top: '#5e93b8', fog: '#b4bfc4', air: '#5c5138', sun: '#ffd7a0', sunI: 2.6, hs: '#fff1d6', hg: '#6b5a48', hi: 1.1, moon: 0, lamps: 0, stars: 0, exp: 1.05 },
];
const COLORS = ['hor', 'top', 'fog', 'air', 'sun', 'hs', 'hg'], NUMBERS = ['sunI', 'hi', 'moon', 'lamps', 'stars', 'exp'];
for (const s of STOPS) for (const k of COLORS) s[k] = new THREE.Color(s[k]);
// With the sky's environment map (sky.js) the ambient light comes from the sky itself (image-based light, about 3x the hemisphere light
// for the same colours), so the hemisphere light is only a small fill and the sun is a little stronger: harder, warmer contrast.
const ENV = { env: 1, hemi: 0.2, hemiNight: 1.05, sun: 1.25 };

const WHITE = new THREE.Color('#fff3d0');
const SHOP_I = 5, SHOP_REACH = 4;    // a lamp in a shop, on whoever is in there (candela), and how far it reaches (m)
// Every light in the game (sun, moon, sky, lamps, windows, neon, headlights, fires) at this share of its strength: 12% down. It is applied to the
// exposure, which every one of them goes through, so none is left out and they keep their balance; the bloom's threshold follows it (postfx.js).
export const LIGHT_LEVEL = 0.88;
const LAMP_I = 70;                     // a street lamp's light (candela): a warm pool on the setts and the walls round it
const BOUNCE = new THREE.Color('#c98f5c'); // sunlight after a bounce off sandstone, tar and ochre paint
const PHASES = [[0, 'MADRUGADA', 'SMALL HOURS'], [5, 'AMANECER', 'DAWN'], [7, 'MAÑANA', 'MORNING'], [12, 'MEDIODÍA', 'MIDDAY'], [14, 'TARDE', 'AFTERNOON'], [19, 'ATARDECER', 'DUSK'], [21, 'NOCHE', 'NIGHT']];

const CSS = `
#clock { position: absolute; top: 14px; left: 14px; width: 148px; zoom: var(--ui, 1); display: grid; grid-template-columns: 38px 1fr; gap: 0 8px; align-items: center;
  background: rgba(28,26,22,.88); border: 2px solid var(--cream); box-shadow: 3px 3px 0 rgba(0,0,0,.4); padding: 5px 9px 6px 6px; z-index: 2; }
#clock .dial { width: 38px; height: 38px; grid-row: 1 / span 2; }
#clock .dial .rim { fill: #14202e; stroke: var(--cream); stroke-width: 2; }
#clock .dial .arc { fill: none; stroke: rgba(239,227,198,.35); stroke-width: 1.4; stroke-dasharray: 2 3; }
#clock .dial .ground { fill: #3a2f22; }
#clock .dial .body { stroke: #1c1a16; stroke-width: 1.5; }
#clock .time { font: 700 22px/1 var(--display); letter-spacing: 1px; align-self: end; text-shadow: 1px 1px 0 #000; font-variant-numeric: tabular-nums; }
#clock .phase { align-self: start; line-height: 1.1; }
#clock .phase b { display: block; font: 600 10px var(--display); letter-spacing: 2px; color: var(--gold); }
#clock .phase small { font: 9px var(--type); opacity: .7; }
#clock .bar { grid-column: 1 / span 2; position: relative; height: 5px; margin-top: 4px; border: 1px solid var(--cream); }
#clock .bar i { position: absolute; top: 0; bottom: 0; }
#clock .bar .now { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1.5px; background: #fff; box-shadow: 0 0 0 1px #000; }
#clock.night { border-color: #8aa4ff; }
`;

export class DayNight {
  constructor(G, { scene, sun, hemi, renderer, city, camera }) {
    Object.assign(this, { g: G, scene, sun, hemi, r: renderer, city, camera });
    const q = new URLSearchParams(location.search), t = q.get('time');
    this.hour = START_HOUR; this.dayMinutes = q.has('daylen') ? Math.max(0, Number(q.get('daylen')) || 0) : DAY_MINUTES;
    if (t) { const [h, m = 0] = t.split(/[:.]/).map(Number); if (Number.isFinite(h)) this.hour = ((h + (m || 0) / 60) % 24 + 24) % 24; }
    else if (Number.isFinite(G.save.clock)) this.hour = ((G.save.clock % 24) + 24) % 24;
    this.cur = Object.fromEntries([...COLORS.map((k) => [k, new THREE.Color()]), ...NUMBERS.map((k) => [k, 0])]);
    this.sunVec = new THREE.Vector3(); this.moonVec = new THREE.Vector3(); this.lightDir = new THREE.Vector3(-0.5, 0.77, 0.38);
    this.elevation = 45; this.night = 0; this.lamps = 0; this.glowShown = -1; this.skyT = -1; this.lampT = 0; this.shown = '';

    // the moon's light (the sun's own light casts the shadows), the lamp pools and the headlights
    this.moon = new THREE.DirectionalLight('#9db4ff', 0); scene.add(this.moon);
    // the sun's light thrown back off the sunlit streets and walls (what a renderer with global illumination works out): a warm light with
    // no shadows from low on the far side, into the shaded walls and up under balconies, cornices, eaves and porticos
    this.bounce = new THREE.DirectionalLight('#d9a66e', 0); scene.add(this.bounce);
    this.lampLights = Array.from({ length: 5 }, () => { const l = new THREE.PointLight('#ffcf85', 0, 26, 2); l.position.set(0, -50, 0); l.userData.lamp = -1; scene.add(l); return l; });
    this.head = new THREE.SpotLight('#fff1c4', 0, 70, 0.6, 0.55, 1); this.head.position.set(0, -50, 0); scene.add(this.head, this.head.target);

    // stars, a moon and a glow round the sun
    const n = 650, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, y = Math.pow(Math.random(), 0.7) * 0.97 + 0.03, r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * r * 960, y * 960, Math.sin(a) * r * 960], i * 3);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#dfe8ff', size: 2.1, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -1; scene.add(this.stars);
    const glow = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.18, 'rgba(255,255,255,.55)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
    })();
    this.moonDisc = new THREE.Mesh(new THREE.CircleGeometry(26, 40), new THREE.MeshBasicMaterial({ color: '#eaf0ff', fog: false, transparent: true, depthWrite: false }));
    this.moonHalo = new THREE.Mesh(new THREE.PlaneGeometry(230, 230), new THREE.MeshBasicMaterial({ map: glow, color: '#8aa4ff', fog: false, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.sunHalo = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.MeshBasicMaterial({ map: glow, color: '#ffb56a', fog: false, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    for (const m of [this.moonDisc, this.moonHalo, this.sunHalo]) { m.renderOrder = 0; m.frustumCulled = false; scene.add(m); }

    // the sky with its photograph, sun and moon, and the environment map (sky.js); without float render targets, the old painted dome
    const r = renderer, floats = r.capabilities.isWebGL2 && (r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'));
    try { this.sky = floats && !q.has('oldsky') ? new Sky(renderer, scene) : null; } catch (e) { console.warn(e); this.sky = null; }
    if (this.sky) {
      for (const m of [city.sky, city.sunDisc, this.moonDisc, this.moonHalo, this.sunHalo]) { m.visible = false; m.layers.disableAll(); } // (layers: nothing turns them back on)
      this.stars.renderOrder = -2; // before the sky, which lets them through where the night is clear
      scene.background = null;
      useSceneEnv();
    }

    // the clock on screen
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    const el = (this.el = document.createElement('div')); el.id = 'clock';
    const day = `<i style="left:${(SUNRISE / 24) * 100}%;width:${((SUNSET - SUNRISE) / 24) * 100}%;background:#d9a441"></i>`;
    el.innerHTML = `<svg class="dial" viewBox="0 0 60 60"><circle class="rim" cx="30" cy="30" r="28"/><path class="ground" d="M2 32a28 28 0 0 0 56 0z"/>
        <path class="arc" d="M9 32a21 21 0 0 1 42 0"/><circle class="body" r="5.5" cx="30" cy="11" /></svg>
      <div class="time">09:00</div><div class="phase"><b>MAÑANA</b><small>MORNING</small></div>
      <div class="bar"><i style="left:0;width:100%;background:#26335c"></i>${day}<span class="now"></span></div>`;
    document.getElementById('hud').append(el);
    this.q = { time: el.querySelector('.time'), es: el.querySelector('.phase b'), en: el.querySelector('.phase small'), body: el.querySelector('.body'), now: el.querySelector('.now') };
    this.set(this.hour);
  }

  /** The hour as "HH:MM". */
  get text() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
  get phase() { let p = PHASES[0]; for (const x of PHASES) if (this.hour >= x[0]) p = x; return p; }

  /** Jump to an hour (0-24). */
  set(hour) { this.hour = ((hour % 24) + 24) % 24; this.g.save.clock = this.hour; this.skyT = -1; this.lighting(true); this.draw(); }

  /** Advance the clock by `dt` seconds of play. */
  update(dt, P) {
    if (this.dayMinutes > 0) { this.hour = (this.hour + (dt * 24) / (this.dayMinutes * 60)) % 24; this.g.save.clock = this.hour; }
    this.lighting(false, P);
    this.draw();
  }

  // ---------------------------------------------------------------- the sky
  /** Where the sun is: a half circle from east (sunrise) over a little south of overhead to west (sunset), then under the horizon. */
  sunPosition(hour = this.hour) {
    const day = SUNSET - SUNRISE, h = (hour - SUNRISE + 24) % 24;
    const a = h <= day ? (Math.PI * h) / day : Math.PI + (Math.PI * (h - day)) / (24 - day);
    return { a, v: this.sunVec.set(Math.cos(a), Math.sin(a), SOUTH * Math.sin(a)).normalize() };
  }

  sample(e) {
    let i = 1; while (i < STOPS.length - 1 && e > STOPS[i].e) i++;
    const A = STOPS[i - 1], B = STOPS[i], k = clamp((e - A.e) / (B.e - A.e), 0, 1), c = this.cur;
    for (const key of COLORS) c[key].copy(A[key]).lerp(B[key], k);
    for (const key of NUMBERS) c[key] = A[key] + (B[key] - A[key]) * k;
  }

  lighting(force, P) {
    const { v } = this.sunPosition(), e = Math.asin(v.y) / DEG;
    this.elevation = e; this.sample(e);
    const c = this.cur, sun = this.sun, scene = this.scene;
    this.moonVec.copy(v).multiplyScalar(-1);
    // the light that casts shadows keeps off the horizon, so dawn and dusk shadows stay inside the shadow map
    this.lightDir.copy(v); this.lightDir.y = Math.max(this.lightDir.y, 0.25); this.lightDir.normalize();
    const sky = this.sky;
    sun.color.copy(c.sun); sun.intensity = c.sunI * (sky ? ENV.sun : 1);
    this.moon.color.set('#9db4ff'); this.moon.intensity = c.moon; this.moon.position.copy(this.moonVec).multiplyScalar(100); this.moon.target.position.set(0, 0, 0);
    this.bounce.color.copy(c.sun).lerp(BOUNCE, 0.6); this.bounce.intensity = c.sunI * 0.26 * clamp(e / 8, 0, 1);
    this.bounce.position.set(-v.x, -0.55, -v.z).normalize().multiplyScalar(100); this.bounce.target.position.set(0, 0, 0);
    // (at night the dark sky gives the walls almost nothing, so the moonlit fill comes back as the sun goes down)
    this.hemi.color.copy(c.hs); this.hemi.groundColor.copy(c.hg); this.hemi.intensity = c.hi * (sky ? ENV.hemi + (ENV.hemiNight - ENV.hemi) * clamp(1 - (e + 12) / 20, 0, 1) : 1);
    scene.fog.color.copy(c.fog); if (!sky) scene.background.copy(c.fog);
    this.setExposure(c.exp);
    this.lamps = c.lamps; this.night = clamp(1 - (e + 12) / 20, 0, 1); // 1 when the sun is 12° below the horizon
    if (force || Math.abs(this.lamps - this.glowShown) > 0.004) { // only touch the materials when the night's lights have really changed
      this.glowShown = this.lamps; NIGHT.value = this.lamps;
      const lm = this.city.lampMat; if (lm) lm.emissiveIntensity = 0.35 + 2.6 * this.lamps;
      this.city.lampGlow?.(this.lamps);
      setCarGlow(this.lamps); setKitGlow(this.lamps); setInteriorGlow(this.lamps);
      this.g.sound.setNight?.(this.lamps);
    }
    this.stars.material.opacity = c.stars;
    this.stars.visible = c.stars > 0.01;
    const cam = this.camera;
    if (sky) {
      this.city.sunDir.copy(v);
      sky.set(c, e, v, this.moonVec);
      if (cam) { sky.follow(cam); this.stars.position.copy(cam.position); }
      // the environment is redone every few minutes of game time (and when the sky picture arrives), not every frame
      if (force || sky.dirty || Math.abs(this.hour - this.skyT) > 0.04 || this.hour < this.skyT) { this.skyT = this.hour; scene.environmentIntensity = ENV.env; sky.refresh(); }
      if (P) this.nightLights(P);
      return;
    }
    lightAir(c.fog, c.top, c.air, v, this.moonVec, e);
    if (cam) {
      this.city.sunDir.copy(v);
      const disc = this.city.sunDisc; disc.visible = e > -4; disc.material.color.copy(c.sun).lerp(WHITE, clamp(e / 25, 0, 1));
      this.sunHalo.visible = e > -8; this.sunHalo.material.opacity = 0.55 * clamp((e + 8) / 14, 0, 1) * (1 - clamp((e - 25) / 40, 0, 0.6));
      this.sunHalo.position.copy(cam.position).addScaledVector(v, 880); this.sunHalo.lookAt(cam.position); this.sunHalo.material.color.copy(c.sun);
      const up = this.moonVec.y > -0.05;
      for (const m of [this.moonDisc, this.moonHalo]) { m.visible = up; m.position.copy(cam.position).addScaledVector(this.moonVec, 880); m.lookAt(cam.position); }
      this.moonDisc.material.opacity = clamp(1 - (e + 2) / 14, 0, 1); this.moonHalo.material.opacity = 0.5 * this.moonDisc.material.opacity;
      this.stars.position.copy(cam.position);
    }
    // the sky dome is recoloured every few minutes of game time, not every frame
    if (force || Math.abs(this.hour - this.skyT) > 0.04 || (this.hour < this.skyT)) this.paintSky(v);
    if (P) this.nightLights(P);
  }

  /** The clock's exposure for this time of day, times the player's brightness setting (graphics.js, in stops). */
  setExposure(v) {
    this.r.toneMappingExposure = v * LIGHT_LEVEL * Math.pow(2, this.g.gfx?.ev ?? 0);
  }

  paintSky(sv) {
    this.skyT = this.hour;
    const sky = this.city.sky, pos = sky.geometry.attributes.position, col = sky.geometry.attributes.color, c = this.cur;
    const e = this.elevation, glow = clamp(1 - Math.abs(e - 1) / 16, 0, 1) * 0.75;        // the glow round the sun at dawn and dusk
    const mglow = clamp(1 - (e + 2) / 14, 0, 1) * 0.12, mv = this.moonVec;                // and a faint one round the moon
    const t = new THREE.Color(), h = new THREE.Color(), tint = new THREE.Color('#ff7a3a'), cool = new THREE.Color('#6f86d8');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / 1000, y = pos.getY(i) / 1000, z = pos.getZ(i) / 1000;
      t.copy(y > 0 ? h.copy(c.hor).lerp(c.top, Math.pow(y, 0.6)) : c.fog);
      if (y > -0.1) {
        const ds = Math.max(0, x * sv.x + y * sv.y + z * sv.z), dm = Math.max(0, x * mv.x + y * mv.y + z * mv.z);
        if (glow > 0) { const k = Math.pow(ds, 7) * glow; t.r += tint.r * k; t.g += tint.g * k; t.b += tint.b * k; }
        if (mglow > 0) { const k = Math.pow(dm, 14) * mglow; t.r += cool.r * k; t.g += cool.g * k; t.b += cool.b * k; }
      }
      col.setXYZ(i, t.r, t.g, t.b);
    }
    col.needsUpdate = true;
  }

  /** In a shop one of the five lights him (the rooms' own light is baked into them): from over the camera's side of him, soft enough that nothing round him flares. */
  shopLight(inside, P) {
    const l = this.lampLights[this.lampLights.length - 1];
    if (!inside) { if (this.inShop) { this.inShop = false; l.distance = 26; l.userData.lamp = -1; l.intensity = 0; this.lampT = 0; } return; }
    this.inShop = true; l.distance = SHOP_REACH;
    const cam = this.camera?.position ?? P, dx = cam.x - P.x, dz = cam.z - P.z, d = Math.hypot(dx, dz) || 1;
    l.position.set(P.x + (dx / d) * 1.5, ground.y(P.x, P.z) + 2.3, P.z + (dz / d) * 1.5);
    l.userData.lamp = -1; l.intensity = SHOP_I * (0.2 + 0.8 * this.lamps);
  }
  // ---------------------------------------------------------------- lights after dark
  nightLights(P) {
    const g = this.g, car = g.player.inCar, on = this.lamps > 0.03;
    // five lamp pools follow the player from lamp to lamp
    this.lampT -= 1 / 60;
    if (on && this.lampT <= 0) {
      this.lampT = 0.25;
      const L = this.city.lamps, near = [];
      for (let i = 0; i < L.length; i++) {
        const d = (L[i][0] - P.x) ** 2 + (L[i][1] - P.z) ** 2;
        if (d > 1600) continue;
        near.push([d, i]);
      }
      near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, this.lampLights.length);
      const want = new Set(near.map((n) => n[1]));
      for (const l of this.lampLights) if (!want.has(l.userData.lamp)) l.userData.lamp = -1; else want.delete(l.userData.lamp);
      for (const l of this.lampLights) if (l.userData.lamp < 0 && want.size) { const i = want.values().next().value; want.delete(i); l.userData.lamp = i; l.position.set(L[i][0], L[i][2] ?? 4.5, L[i][1]); }
    }
    const level = this.city.lampLevel || (() => 1); // a lamp that flickers or is knocked down (lamps.js)
    for (const l of this.lampLights) l.intensity = on && l.userData.lamp >= 0 ? LAMP_I * this.lamps * level(l.userData.lamp) : 0;
    this.shopLight(!car && inShop(P.x, P.z), P);
    // the next lamps out, in the world's own shaders (lampfield.js)
    this.fieldT = (this.fieldT ?? 0) - 1 / 60;
    if (this.fieldT <= 0 || (!on && this.fieldOn)) {
      this.fieldT = 0.2; this.fieldOn = on;
      const cam = this.camera?.position ?? P, skip = new Set(this.lampLights.map((l) => l.userData.lamp));
      fillLamps(this.city.lamps, skip, cam.x, cam.z, level, on ? this.lamps : 0, LAMP_I);
    }
    // the headlights of every car that is being driven, the player's own among them (the nearest few go into the world's shaders)
    { const cam = this.camera?.position ?? P; fillCars(g.cars, null, cam.x, cam.z, on ? this.lamps : 0); }
    // and a real spot light from the player's car, which also lights the people and the cars in front of it (the world's own surfaces take theirs from the field above).
    // (Its height is over the ground under the car: it sat at 0.9 m above sea level, which is inside the hill the streets stand on, so it lit nothing.)
    const h = this.head;
    if (on && car) {
      const fx = Math.sin(car.heading), fz = Math.cos(car.heading), y = car.group.position.y, tx = car.x + fx * 24, tz = car.z + fz * 24;
      // (at the car's nose: from further back it stood in the engine bay and lit the dashboard up in the driver's face. It falls off slowly, decay 1, so that
      // it still reaches the people down the road without whiting out what is right in front of the bonnet.)
      const nose = car.spec.len / 2 + 0.1;
      h.position.set(car.x + fx * nose, y + 0.9, car.z + fz * nose); h.target.position.set(tx, Math.max(ground.y(tx, tz), y - 2), tz);
      h.intensity = 24 * this.lamps;
    } else h.intensity = 0;
  }

  // ---------------------------------------------------------------- the clock on screen
  draw() {
    const text = this.text, q = this.q;
    if (text === this.shown) return;
    this.shown = text;
    q.time.textContent = text;
    const [, es, en] = this.phase; if (q.es.textContent !== es) { q.es.textContent = es; q.en.textContent = en; }
    q.now.style.left = `${(this.hour / 24) * 100}%`;
    const { a } = this.sunPosition(), moon = this.elevation < -2, b = moon ? a - Math.PI : a; // the dial shows whichever of the two is above the horizon
    q.body.setAttribute('cx', (30 - 21 * Math.cos(b)).toFixed(1)); q.body.setAttribute('cy', (32 - 21 * Math.sin(b)).toFixed(1));
    q.body.setAttribute('fill', moon ? '#dfe8ff' : this.elevation < 12 ? '#ff9a50' : '#ffd25a');
    this.el.classList.toggle('night', moon);
  }
}
