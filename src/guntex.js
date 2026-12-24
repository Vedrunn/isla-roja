// Procedural surface finishes for the weapons: brushed and blued steel, figured walnut, diamond checkering, bakelite, rubber and the stamped markings.
// Each finish is a colour map plus a normal map (and for metal a roughness map) drawn on small canvases, so the guns have real grain, pitting and
// knurling under the light instead of flat colour. Used by gunmodels.js for both the HUD pictures and the guns in the player's hands.
import * as THREE from 'three';

function seeded(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** A canvas as a repeating texture. */
function texture(c, { srgb = true, repeat = [1, 1], aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.repeat.set(repeat[0], repeat[1]);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A grey height canvas turned into a tangent-space normal map (wraps round the edges, so it tiles). */
function normalFrom(height, strength = 2) {
  const w = height.width, h = height.height, src = height.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h), ctx = out.getContext('2d'), img = ctx.createImageData(w, h);
  const at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/** Brushed or machined steel: long fine streaks along the barrel, a little pitting and wear. Returns { map, normalMap, roughnessMap }. */
function steelMaps({ base, light = 255, dark = 0, streak = 0.18, pits = 0.5, wear = 0.0, seed = 3, rough = 0.5 }) {
  const W = 256, H = 256, c = canvas(W, H), g = c.getContext('2d'), r = seeded(seed), h = canvas(W, H), hg = h.getContext('2d'), rc = canvas(W, H), rg = rc.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, H);
  rg.fillStyle = `rgb(${rough * 255 | 0},${rough * 255 | 0},${rough * 255 | 0})`; rg.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) { // machining streaks
    const y = r() * H, x = r() * W, len = 20 + r() * 120, a = r() * streak, hi = r() < 0.5;
    g.fillStyle = hi ? `rgba(${light},${light},${light},${a})` : `rgba(${dark},${dark},${dark},${a * 1.2})`; g.fillRect(x, y, len, 0.6 + r() * 0.8);
    hg.fillStyle = hi ? `rgba(255,255,255,${a * 1.5})` : `rgba(0,0,0,${a * 1.5})`; hg.fillRect(x, y, len, 0.6 + r() * 0.8);
    rg.fillStyle = `rgba(${hi ? 255 : 0},${hi ? 255 : 0},${hi ? 255 : 0},${a * 0.6})`; rg.fillRect(x, y, len, 1);
  }
  for (let i = 0; i < 2400 * pits; i++) { // pitting and fine grain
    const x = r() * W, y = r() * H, s = 0.6 + r() * 1.6, a = 0.15 + r() * 0.45;
    g.fillStyle = `rgba(0,0,0,${a * 0.5})`; g.fillRect(x, y, s, s);
    hg.fillStyle = `rgba(0,0,0,${a})`; hg.fillRect(x, y, s, s);
    rg.fillStyle = `rgba(255,255,255,${a * 0.5})`; rg.fillRect(x, y, s, s);
  }
  for (let i = 0; i < 160 * wear; i++) { // bright rubbed patches and scratches where the finish is worn
    const x = r() * W, y = r() * H, len = 3 + r() * 26, ang = (r() - 0.5) * 0.5;
    g.strokeStyle = `rgba(${light},${light},${light},${0.1 + r() * 0.3})`; g.lineWidth = 0.5 + r() * 1.2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
    rg.strokeStyle = 'rgba(255,255,255,0.35)'; rg.lineWidth = 1.4; rg.beginPath(); rg.moveTo(x, y); rg.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); rg.stroke();
  }
  return { map: c, normal: normalFrom(h, 1.6), rough: rc };
}

/** Walnut: flowing grain with a darker figure, pores and a little shine. */
function woodMaps({ base, dark, light, seed = 11, contrast = 1 }) {
  const W = 512, H = 256, c = canvas(W, H), g = c.getContext('2d'), r = seeded(seed), h = canvas(W, H), hg = h.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, W, H); hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, H);
  for (let k = 0; k < 4; k++) { // wide soft bands: the figure
    const y = r() * H, hh = 18 + r() * 40, gr = g.createLinearGradient(0, y - hh, 0, y + hh);
    gr.addColorStop(0, `rgba(${dark},0)`); gr.addColorStop(0.5, `rgba(${dark},${0.2 * contrast})`); gr.addColorStop(1, `rgba(${dark},0)`); g.fillStyle = gr; g.fillRect(0, y - hh, W, hh * 2);
  }
  for (let i = 0; i < 260; i++) { // grain lines that wander gently along the stock
    const y0 = r() * H, a = (0.05 + r() * 0.26) * contrast, amp = 1.5 + r() * 6, ph = r() * 6.3, fr = 0.006 + r() * 0.02, lw = 0.4 + r() * 2;
    const dk = r() < 0.7; g.strokeStyle = dk ? `rgba(${dark},${a})` : `rgba(${light},${a * 0.7})`; g.lineWidth = lw;
    hg.strokeStyle = dk ? `rgba(0,0,0,${a * 1.4})` : `rgba(255,255,255,${a})`; hg.lineWidth = lw;
    for (const q of [g, hg]) {
      q.beginPath();
      for (let x = 0; x <= W; x += 8) q.lineTo(x, y0 + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 2.7 + ph * 2) * amp * 0.35);
      q.stroke();
    }
  }
  for (let i = 0; i < 700; i++) { // open pores
    const x = r() * W, y = r() * H, len = 2 + r() * 7; g.fillStyle = `rgba(${dark},${0.18 + r() * 0.3})`; g.fillRect(x, y, len, 0.7);
    hg.fillStyle = 'rgba(0,0,0,0.5)'; hg.fillRect(x, y, len, 0.9);
  }
  return { map: c, normal: normalFrom(h, 1.4) };
}

/** Diamond checkering cut into wood or plastic: pyramids in a 45 degree grid. */
function checkerMaps({ base, groove, cell = 12 }) {
  const S = 128, c = canvas(S, S), g = c.getContext('2d'), h = canvas(S, S), hg = h.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  const img = hg.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + y) / cell, v = (x - y) / cell, fu = Math.abs(u - Math.round(u)) * 2, fv = Math.abs(v - Math.round(v)) * 2, hgt = (1 - Math.max(fu, fv)) ** 0.8, i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255 * hgt; img.data[i + 3] = 255;
    if (hgt < 0.22) { g.fillStyle = groove; g.fillRect(x, y, 1, 1); }
  }
  hg.putImageData(img, 0, 0);
  return { map: c, normal: normalFrom(h, 3.4) };
}

/** Moulded plastic / bakelite: mottled with fine moulding texture. */
function plasticMaps({ base, mottle, seed = 5 }) {
  const S = 256, c = canvas(S, S), g = c.getContext('2d'), r = seeded(seed), h = canvas(S, S), hg = h.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, S, S); hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) { // swirls of two colours
    const x = r() * S, y = r() * S, rad = 6 + r() * 30, gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(${mottle},${0.1 + r() * 0.22})`); gr.addColorStop(1, `rgba(${mottle},0)`); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 3500; i++) { const x = r() * S, y = r() * S; g.fillStyle = `rgba(0,0,0,${r() * 0.1})`; g.fillRect(x, y, 1.5, 1.5); hg.fillStyle = `rgba(${r() < 0.5 ? 0 : 255},${r() < 0.5 ? 0 : 255},${r() < 0.5 ? 0 : 255},0.18)`; hg.fillRect(x, y, 1.3, 1.3); }
  return { map: c, normal: normalFrom(h, 1.0) };
}

/** Human skin, drawn big enough to be seen on the fist of the HUD picture: mottled warm tones, pores, fine crossing wrinkles and a few liver spots. */
function skinMaps({ base = '#b98462', seed = 17 } = {}) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), r = seeded(seed), h = canvas(S, S), hg = h.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, S, S); hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
  const blot = (rgb, n, rad0, rad1, a0, a1) => { // soft patches of colour (they wrap round the edges so the tile does not show)
    for (let i = 0; i < n; i++) {
      const x = r() * S, y = r() * S, rad = rad0 + r() * (rad1 - rad0), a = a0 + r() * (a1 - a0);
      for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = gr; g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
      }
    }
  };
  blot('196,106,88', 60, 18, 60, 0.05, 0.13);   // blood under the skin
  blot('120,78,52', 50, 10, 40, 0.05, 0.12);    // sun
  blot('226,170,140', 40, 14, 46, 0.05, 0.1);   // paler stretches
  blot('96,58,34', 14, 3, 7, 0.18, 0.34);       // liver spots
  for (let i = 0; i < 520; i++) { // the fine network of wrinkles: two crossing families of short lines
    const x = r() * S, y = r() * S, len = 10 + r() * 36, a = (r() < 0.5 ? 0.6 : -0.6) + (r() - 0.5) * 0.5, dx = Math.cos(a) * len, dy = Math.sin(a) * len, al = 0.05 + r() * 0.12;
    for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      g.strokeStyle = `rgba(70,38,24,${al})`; g.lineWidth = 0.8 + r() * 0.7; g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + dx, y + oy + dy); g.stroke();
      hg.strokeStyle = `rgba(0,0,0,${al * 2.6})`; hg.lineWidth = 1.3; hg.beginPath(); hg.moveTo(x + ox, y + oy); hg.lineTo(x + ox + dx, y + oy + dy); hg.stroke();
    }
  }
  for (let i = 0; i < 7000; i++) { // pores
    const x = r() * S, y = r() * S, a = 0.1 + r() * 0.22; g.fillStyle = `rgba(60,30,20,${a * 0.7})`; g.fillRect(x, y, 1.6, 1.6);
    hg.fillStyle = `rgba(0,0,0,${a * 2.2})`; hg.fillRect(x - 0.4, y - 0.4, 2.4, 2.4);
  }
  for (let i = 0; i < 900; i++) { const x = r() * S, y = r() * S; hg.fillStyle = `rgba(255,255,255,${0.06 + r() * 0.1})`; hg.fillRect(x, y, 2.5, 2.5); }
  return { map: c, normal: normalFrom(h, 2.4) };
}

/** Cotton shirt cloth: a plain weave, threads a little uneven, a faint soft sheen from the cloth fibres. */
function clothMaps({ base = '#efe9d8', seed = 23 } = {}) {
  const S = 256, c = canvas(S, S), g = c.getContext('2d'), r = seeded(seed), h = canvas(S, S), hg = h.getContext('2d');
  const img = g.createImageData(S, S), himg = hg.createImageData(S, S), T = 4, col = new THREE.Color(base).convertLinearToSRGB();
  const warp = new Float32Array(S / T), weft = new Float32Array(S / T);
  for (let i = 0; i < S / T; i++) { warp[i] = 0.9 + r() * 0.16; weft[i] = 0.9 + r() * 0.16; } // some threads are a little darker or fatter
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const iu = Math.floor(x / T), iv = Math.floor(y / T), fu = (x % T) / T, fv = (y % T) / T, over = (iu + iv) & 1; // which thread is on top here
    const hgt = over ? Math.sin(Math.PI * fu) : Math.sin(Math.PI * fv), k = (over ? warp[iu % (S / T)] : weft[iv % (S / T)]) * (0.8 + 0.2 * hgt), n = (r() - 0.5) * 0.06, i = (y * S + x) * 4;
    img.data[i] = col.r * 255 * (k + n); img.data[i + 1] = col.g * 255 * (k + n); img.data[i + 2] = col.b * 255 * (k + n); img.data[i + 3] = 255;
    himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = 255 * (0.3 + 0.7 * hgt * k); himg.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); hg.putImageData(himg, 0, 0);
  return { map: c, normal: normalFrom(h, 3.2) };
}

/** Stamped or etched lettering on a transparent plate (placed on the flat of a slide, a receiver or a barrel). */
export function stampTexture(lines, { w = 512, h = 96, color = '#d9dcde', font = 'bold 34px "Courier New", monospace', ink = 0.85 } = {}) {
  const c = canvas(w, h), g = c.getContext('2d');
  g.clearRect(0, 0, w, h); g.fillStyle = color; g.globalAlpha = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font;
  const step = h / lines.length;
  lines.forEach((t, i) => g.fillText(t, w / 2, step * (i + 0.5), w - 12));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---------------------------------------------------------------------------------------------------------------------------------
const std = (o) => new THREE.MeshStandardMaterial(o);
const phys = (o) => new THREE.MeshPhysicalMaterial(o);

let MAPS = null; // the canvases are drawn once and every set of materials (the HUD pictures, the guns in hand) makes its own textures from them
function drawMaps() {
  return MAPS ??= {
    blue: steelMaps({ base: '#26303b', light: 190, dark: 0, streak: 0.2, pits: 0.6, wear: 0.9, seed: 3, rough: 0.34 }),
    park: steelMaps({ base: '#3a3f3a', light: 150, dark: 0, streak: 0.14, pits: 1.2, wear: 0.4, seed: 8, rough: 0.62 }),
    bright: steelMaps({ base: '#b4bbc2', light: 255, dark: 30, streak: 0.3, pits: 0.3, wear: 0.3, seed: 6, rough: 0.28 }),
    nick: steelMaps({ base: '#c9ced1', light: 255, dark: 60, streak: 0.12, pits: 0.2, wear: 0.2, seed: 13, rough: 0.2 }),
    walnut: woodMaps({ base: '#47260f', dark: '26,11,4', light: '150,98,54', seed: 11 }),
    walnutDark: woodMaps({ base: '#321a0a', dark: '16,7,2', light: '120,74,40', seed: 5, contrast: 1.2 }),
    ak: woodMaps({ base: '#66320f', dark: '40,16,4', light: '176,108,56', seed: 21 }),
    check: checkerMaps({ base: '#4a280f', groove: 'rgba(24,10,4,0.9)', cell: 11 }),
    checkPlastic: checkerMaps({ base: '#1a1a1c', groove: 'rgba(0,0,0,0.9)', cell: 10 }),
    bake: plasticMaps({ base: '#6e2c14', mottle: '170,80,30', seed: 5 }),
    black: plasticMaps({ base: '#19191c', mottle: '70,70,76', seed: 9 }),
    skin: skinMaps({ base: '#b98462', seed: 17 }),
    cloth: clothMaps({ base: '#c9b994', seed: 23 }),   // (Calvin's old shirt, yellowed with wear)
  };
}

// Texture sets of the guns modelled outside the game (gunmodels.js loadGunAssets): id -> { diff, nor, arm } images.
const SCANS = {};
export function setGunScan(id, images) { SCANS[id] = images; }
/** A physically based material from a texture set: colour, normal map, and roughness (green) with metalness (blue) in one picture.
 *  Each call makes its own textures from the shared pictures, because every renderer (the HUD pictures, the game) uploads its own. */
function scanned({ diff, nor, arm }) {
  const T = (img, srgb) => { const t = new THREE.Texture(img); t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const rm = T(arm);
  return std({ color: '#ffffff', map: T(diff, true), normalMap: T(nor), normalScale: new THREE.Vector2(1, 1), roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1 });
}

/** All the weapon materials, finished and ready to share between every gun. */
export function gunMaterials() {
  const { blue, park, bright, nick, walnut, walnutDark, ak, check, checkPlastic, bake, black, skin, cloth } = drawMaps();
  const scans = {}; for (const id in SCANS) scans[id] = scanned(SCANS[id]);

  const T = (c, o) => texture(c, o), N = (c, rep) => texture(c, { srgb: false, repeat: rep });
  const metal = (m, o = {}) => std({ color: '#ffffff', map: T(m.map, { repeat: [0.2, 0.2] }), normalMap: N(m.normal, [0.2, 0.2]), roughnessMap: N(m.rough, [0.2, 0.2]), normalScale: new THREE.Vector2(0.6, 0.6), metalness: 0.95, roughness: 1, ...o });
  const woody = (m, o = {}) => phys({ color: '#ffffff', map: T(m.map, { repeat: [0.07, 0.09] }), normalMap: N(m.normal, [0.07, 0.09]), normalScale: new THREE.Vector2(0.55, 0.55), metalness: 0, roughness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.28, ...o });
  const plastic = (m, rep, o = {}) => std({ color: '#ffffff', map: T(m.map, { repeat: rep }), normalMap: N(m.normal, rep), normalScale: new THREE.Vector2(0.7, 0.7), metalness: 0, roughness: 0.55, ...o });
  return {
    blue: metal(blue), parkerized: metal(park, { metalness: 0.8 }), steel: metal(bright, { metalness: 1 }), nickel: metal(nick, { metalness: 1 }),
    dull: std({ color: '#4d555d', metalness: 0.85, roughness: 0.5 }),
    wood: woody(walnut), woodDark: woody(walnutDark), akWood: woody(ak, { clearcoat: 0.3 }),
    grip: woody(check, { map: T(check.map, { repeat: [0.45, 0.45] }), normalMap: N(check.normal, [0.45, 0.45]), normalScale: new THREE.Vector2(1.1, 1.1), clearcoat: 0.25, roughness: 0.55 }),
    gripBlack: plastic(checkPlastic, [0.5, 0.5], { normalScale: new THREE.Vector2(1.1, 1.1) }),
    bake: plastic(bake, [0.12, 0.12], { roughness: 0.4 }), black: plastic(black, [0.12, 0.12], { roughness: 0.6 }),
    rubber: std({ color: '#101011', metalness: 0, roughness: 0.88 }), dark: std({ color: '#050506', metalness: 0, roughness: 0.9 }),
    hollow: std({ color: '#030303', metalness: 0, roughness: 1, side: THREE.BackSide }), // the inside of a gun that is a thin shell
    brass: std({ color: '#d0a24a', metalness: 1, roughness: 0.28 }), copper: std({ color: '#b5602e', metalness: 1, roughness: 0.35 }),
    hull: std({ color: '#b3261e', metalness: 0, roughness: 0.55 }), lead: std({ color: '#8e9296', metalness: 0.9, roughness: 0.45 }),
    glass: std({ color: '#122033', metalness: 0.2, roughness: 0.05, emissive: '#0b2a55', emissiveIntensity: 0.6 }),
    // the fist of the HUD picture (fist.js): skin with pores and wrinkles (the colour variations of the fist itself ride on its vertices) and cotton
    skin: phys({ color: '#ffffff', vertexColors: true, map: T(skin.map, { repeat: [1, 1] }), normalMap: N(skin.normal, [1, 1]), normalScale: new THREE.Vector2(1.0, 1.0), metalness: 0, roughness: 0.52,
      clearcoat: 0.16, clearcoatRoughness: 0.38, sheen: 0.25, sheenColor: new THREE.Color('#e88a70'), sheenRoughness: 0.55 }),
    cloth: phys({ color: '#ffffff', vertexColors: true, map: T(cloth.map, { repeat: [1, 1] }), normalMap: N(cloth.normal, [1, 1]), normalScale: new THREE.Vector2(0.9, 0.9), metalness: 0, roughness: 0.9,
      sheen: 0.7, sheenColor: new THREE.Color('#fff6e4'), sheenRoughness: 0.65, side: THREE.DoubleSide }),
    ...scans, // ak47, tommy, tdrum, beretta, berettamag, mauser, remington, kar98k, machete (once loaded)
  };
}

/** A stamped plate for a flat side: a plane that sits just off the surface. */
export function stampPlate(lines, w, h, opts) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({
    map: stampTexture(lines, { w: Math.round(w * 40), h: Math.round(h * 40), ...opts }), transparent: true, metalness: 0.9, roughness: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  return m;
}
