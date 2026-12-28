// The textures of the bank's moving things (bankprops.js, bagmesh.js), painted on canvases when the game starts: waxed canvas with
// its stitching, sacking with its stencil, the banknotes of the payroll and their paper bands, steel and walnut. Nothing is loaded.
import * as THREE from 'three';

let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function texture(c, color = true) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; return t;
}
/** Speckle and fine lines: what makes cloth and paper not flat colour. */
function grain(g, w, h, n, spread, len = 1) {
  for (let i = 0; i < n; i++) {
    const v = rnd() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${rnd() * spread})`;
    g.fillRect(rnd() * w, rnd() * h, rnd() < 0.5 ? len : 1, rnd() < 0.5 ? 1 : len);
  }
}
/** A weave: threads over and under, both ways. */
function weave(g, w, h, step, a) {
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const over = ((x / step) + (y / step)) % 2 < 1;
    g.fillStyle = over ? `rgba(255,255,255,${a * (0.5 + rnd())})` : `rgba(0,0,0,${a * (0.8 + rnd())})`;
    g.fillRect(x, y, over ? step : step - 1, over ? step - 1 : step);
  }
}
/** A normal map from a canvas of heights (grey: 128 level). */
function normals(height, strength) {
  const w = height.width, h = height.height, src = height.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, g] = canvas(w, h), out = g.createImageData(w, h), d = out.data;
  const at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength, ny = (at(x, y + 1) - at(x, y - 1)) * strength, k = 1 / Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
    d[i] = 128 + 127 * nx * k; d[i + 1] = 128 + 127 * ny * k; d[i + 2] = 128 + 127 * k; d[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  return texture(c, false);
}
/** A row of stitches along a line, on the colour and (raised) on the heights. */
function stitch(g, H, x0, y0, x1, y1, thread = '#c9b98c') {
  for (const [ctx, style, wd] of [[g, 'rgba(0,0,0,.35)', 5], [g, thread, 2.4], [H, '#d8d8d8', 3]]) {
    ctx.strokeStyle = style; ctx.lineWidth = wd; ctx.setLineDash([7, 5]); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
  }
}

/** The bag's cloth, unrolled: across is along the bag, down is round it (top at both edges, the floor in the middle). */
export function bagSkin() {
  seed = 11;
  const W = 1024, H = 1024, [c, g] = canvas(W, H), [hc, hg] = canvas(W, H);
  g.fillStyle = '#4c4a30'; g.fillRect(0, 0, W, H); hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, H);
  // faded and rubbed where a bag is: broad soft blotches
  for (let i = 0; i < 90; i++) {
    const x = rnd() * W, y = rnd() * H, r = 30 + rnd() * 130, light = rnd() < 0.55, q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, light ? 'rgba(186,170,118,.11)' : 'rgba(20,18,8,.14)'); q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  weave(g, W, H, 4, 0.055); weave(hg, W, H, 4, 0.12); grain(g, W, H, 26000, 0.10, 3);
  // the leather base, and the patches the handles are sewn to
  const leather = (x, y, w, h) => {
    g.fillStyle = '#3a2416'; g.fillRect(x, y, w, h); hg.fillStyle = '#9a9a9a'; hg.fillRect(x, y, w, h);
    for (let i = 0; i < w * h / 90; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '170,120,80'},${rnd() * 0.16})`; g.beginPath(); g.arc(x + rnd() * w, y + rnd() * h, 1 + rnd() * 3, 0, 7); g.fill(); }
    stitch(g, hg, x + 9, y + 9, x + w - 9, y + 9); stitch(g, hg, x + 9, y + h - 9, x + w - 9, y + h - 9);
    stitch(g, hg, x + 9, y + 9, x + 9, y + h - 9); stitch(g, hg, x + w - 9, y + 9, x + w - 9, y + h - 9);
  };
  leather(W * 0.06, H * 0.39, W * 0.88, H * 0.22);
  for (const u of [0.29, 0.71]) for (const v of [0.14, 0.86]) leather(W * u - 32, H * v - 46, 64, 92);
  for (const u of [0.29, 0.71]) {   // the straps' webbing, sewn down from the base to the patches
    for (const [a, b] of [[0.14, 0.39], [0.61, 0.86]]) {
      g.fillStyle = '#2f2c1b'; g.fillRect(W * u - 20, H * a, 40, H * (b - a)); hg.fillStyle = '#a8a8a8'; hg.fillRect(W * u - 20, H * a, 40, H * (b - a));
      stitch(g, hg, W * u - 13, H * a, W * u - 13, H * b); stitch(g, hg, W * u + 13, H * a, W * u + 13, H * b);
    }
  }
  // seams: round the two ends, beside the zip
  for (const u of [0.055, 0.945]) {
    for (const [ctx, style] of [[g, '#35331f'], [hg, '#b8b8b8']]) { ctx.fillStyle = style; ctx.fillRect(W * u - 9, 0, 18, H); }
    stitch(g, hg, W * u - 14, 0, W * u - 14, H); stitch(g, hg, W * u + 14, 0, W * u + 14, H);
  }
  for (const v of [0.045, 0.955]) {
    g.fillStyle = '#35331f'; g.fillRect(W * 0.06, H * v - 14, W * 0.88, 28); hg.fillStyle = '#a0a0a0'; hg.fillRect(W * 0.06, H * v - 14, W * 0.88, 28);
    stitch(g, hg, W * 0.06, H * v + (v < 0.5 ? 18 : -18), W * 0.94, H * v + (v < 0.5 ? 18 : -18));
  }
  return { map: texture(c), normalMap: normals(hc, 3.2) };
}

/** Webbing, for the handles. */
export function webbing() {
  seed = 23;
  const [c, g] = canvas(64, 256);
  g.fillStyle = '#37331f'; g.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 6) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, y, 64, 2); g.fillStyle = 'rgba(220,205,150,.12)'; g.fillRect(0, y + 3, 64, 1); }
  for (const x of [7, 57]) { g.strokeStyle = '#b9a878'; g.lineWidth = 2; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  const t = texture(c); t.wrapT = THREE.RepeatWrapping; t.wrapS = THREE.ClampToEdgeWrapping; return t;
}

/** The payroll sack: coarse jute, the bank's stencil on the front. */
export function burlap() {
  seed = 37;
  const W = 1024, H = 512, [c, g] = canvas(W, H), [hc, hg] = canvas(W, H);
  g.fillStyle = '#a58a5c'; g.fillRect(0, 0, W, H); hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, H);
  weave(g, W, H, 6, 0.10); weave(hg, W, H, 6, 0.24); grain(g, W, H, 18000, 0.16, 5);
  g.fillStyle = 'rgba(28,20,12,.82)'; g.textAlign = 'center';
  g.font = 'bold 74px Georgia, serif'; g.fillText('B.N.C.', W / 2, H * 0.52);
  g.font = 'bold 34px Georgia, serif'; g.fillText('NÓMINA · 1970', W / 2, H * 0.66);
  g.strokeStyle = 'rgba(28,20,12,.7)'; g.lineWidth = 5; g.strokeRect(W / 2 - 150, H * 0.36, 300, H * 0.36);
  for (let i = 0; i < 2600; i++) { g.fillStyle = 'rgba(165,138,92,.75)'; g.fillRect(W / 2 - 160 + rnd() * 320, H * 0.34 + rnd() * H * 0.4, 1 + rnd() * 3, 1); }   // (the stencil is worn)
  for (const x of [W * 0.25, W * 0.75]) { stitch(g, hg, x, 0, x, H, '#5d4a2e'); }
  const t = texture(c); t.wrapS = THREE.RepeatWrapping;
  const n = normals(hc, 3.5); n.wrapS = THREE.RepeatWrapping;
  return { map: t, normalMap: n };
}

/** The face of a banknote of the payroll: an engraved-looking green note, drawn for the game. */
export function noteFace(value) {
  seed = 41 + value;
  const W = 512, H = 240, [c, g] = canvas(W, H);
  g.fillStyle = '#c3c9a0'; g.fillRect(0, 0, W, H); grain(g, W, H, 5000, 0.08, 4);
  const ink = value >= 200 ? '#5a3c24' : '#24482f';
  g.strokeStyle = ink; g.fillStyle = ink;
  g.lineWidth = 6; g.strokeRect(14, 14, W - 28, H - 28); g.lineWidth = 1.5; g.strokeRect(24, 24, W - 48, H - 48);
  g.lineWidth = 0.8;
  for (const cx of [78, W - 78]) for (let k = 0; k < 18; k++) { g.beginPath(); g.ellipse(cx, H / 2, 46, 16 + (k % 3) * 9, (k * Math.PI) / 18, 0, 7); g.stroke(); }
  for (let y = 34; y < H - 30; y += 5) { g.beginPath(); for (let x = 130; x <= W - 130; x += 6) g.lineTo(x, y + Math.sin(x * 0.11 + y) * 2); g.globalAlpha = 0.25; g.stroke(); g.globalAlpha = 1; }
  g.beginPath(); g.ellipse(W / 2, H / 2 + 6, 58, 66, 0, 0, 7); g.fillStyle = '#c3c9a0'; g.fill(); g.lineWidth = 3; g.stroke();
  g.fillStyle = ink; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 17 : 42; g.lineTo(W / 2 + r * Math.cos(a), H / 2 + 8 + r * Math.sin(a)); }
  g.fill();
  g.textAlign = 'center'; g.font = 'bold 27px Georgia, serif'; g.fillText('BANCO NACIONAL DE CUBA', W / 2, 54);
  g.font = 'bold 52px Georgia, serif'; for (const [x, y] of [[62, 78], [W - 62, 78], [62, H - 42], [W - 62, H - 42]]) g.fillText(String(value), x, y);
  g.font = '18px Georgia, serif'; g.fillText('PESOS · 1970', W / 2, H - 34);
  return texture(c);
}

/** The long side of a bundle: the edges of a hundred notes. */
export function noteEdge() {
  seed = 53;
  const [c, g] = canvas(256, 64);
  g.fillStyle = '#bfc4a2'; g.fillRect(0, 0, 256, 64);
  for (let y = 0; y < 64; y += 2) { g.fillStyle = `rgba(${40 + rnd() * 30},${60 + rnd() * 30},40,${0.18 + rnd() * 0.3})`; g.fillRect(rnd() * 3 - 1.5, y, 256, 1); }
  grain(g, 256, 64, 700, 0.18, 6);
  return texture(c);
}

/** The paper strap round a bundle. */
export function noteBand(value) {
  seed = 61 + value;
  const [c, g] = canvas(128, 256);
  g.fillStyle = value >= 200 ? '#d9b4a0' : '#e6dab2'; g.fillRect(0, 0, 128, 256); grain(g, 128, 256, 900, 0.1, 3);
  g.fillStyle = '#4a2f22'; g.fillRect(8, 0, 4, 256); g.fillRect(116, 0, 4, 256);
  g.save(); g.translate(64, 128); g.rotate(-Math.PI / 2); g.textAlign = 'center';
  g.font = 'bold 34px Georgia, serif'; g.fillText('B.N.C.', 0, -8); g.font = 'bold 40px Georgia, serif'; g.fillText(`$${value * 100 >= 1000 ? '' : ''}${value}`, 0, 36);
  g.restore();
  return texture(c);
}

/** Brushed steel, a little worn. */
export function steel() {
  seed = 71;
  const [c, g] = canvas(256, 128);
  g.fillStyle = '#6d7276'; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.09})`; g.fillRect(rnd() * 256, rnd() * 128, 20 + rnd() * 90, 1); }
  for (let i = 0; i < 16; i++) { const x = rnd() * 256, y = rnd() * 128, q = g.createRadialGradient(x, y, 0, x, y, 30); q.addColorStop(0, 'rgba(20,18,14,.14)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - 30, y - 30, 60, 60); }
  return texture(c);
}

export function walnut() {
  seed = 83;
  const [c, g] = canvas(256, 128);
  g.fillStyle = '#4a2c18'; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 90; i++) {
    const y = rnd() * 128, amp = 1 + rnd() * 4, p = rnd() * 7;
    g.strokeStyle = `rgba(${rnd() < 0.6 ? '20,9,3' : '150,100,60'},${0.12 + rnd() * 0.3})`; g.lineWidth = 0.5 + rnd() * 2;
    g.beginPath(); for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin(x * 0.02 + p) * amp); g.stroke();
  }
  grain(g, 256, 128, 2000, 0.1, 4);
  return texture(c);
}
