// The faces of the road signs, drawn on canvases (nothing is loaded): one atlas holds every sign's face and the steel they hang on, a second the
// street-name plates (one cell per name). Each face is painted flat, as a sign is, and then weathered (road grime from below, rain streaks, scratches,
// specks, rust at the bolts, a sun-bleached cast), so no two kinds of paint look new. The geometry that carries them is roadsigns.js.
//
// SIGNS lists every kind: its plate's shape and size in metres, and the cell it is drawn in. Shapes (roadsigns.js builds each): rect (rounded corners,
// any size), oct (the PARE octagon), tri (the inverted yield triangle), dia (the warning diamond), pent (the school pentagon), disc.
import * as THREE from 'three';

const C = { red: '#b6161f', white: '#f5f3ea', black: '#16150f', yellow: '#f5bf1c', lime: '#cfdc2a', blue: '#0d4f97', navy: '#0b3e78', steel: '#9ca3a9' };
export const SPEEDS = [30, 40, 50, 60, 80];
const FONT = 'Oswald, "Arial Narrow", "Helvetica Neue", Arial, sans-serif', BOLD = '"Arial Black", "Arial Bold", Arial, Helvetica, sans-serif';
const GUT = 8;   // the margin round each cell that carries its own paint, so mip maps do not bleed one sign into the next

const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ---------------------------------------------------------------- small drawing helpers
const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
const scaled = (pts, k, cx, cy) => pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
const ngon = (n, cx, cy, r, a0 = 0) => Array.from({ length: n }, (_, i) => [cx + Math.cos(a0 + (i * 2 * Math.PI) / n) * r, cy + Math.sin(a0 + (i * 2 * Math.PI) / n) * r]);
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function text(g, s, x, y, size, color, font = FONT, weight = 700, spacing = 0) {
  g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = `${spacing}px`;
  g.fillText(s, x + spacing / 2, y);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
}
/** Shrinks a line of text until it is no wider than `max`. */
function fit(g, s, max, size, font = FONT, weight = 700) { g.font = `${weight} ${size}px ${font}`; const w = g.measureText(s).width; return w > max ? size * (max / w) : size; }
/** A thin border line inside a plate's edge, the way sheeting signs carry one. */
function border(g, drawPath, color, width) { drawPath(); g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.stroke(); }

// ---------------------------------------------------------------- the pictograms (black, on yellow)
function walker(g, x, y, s, color = C.black) {   // a pedestrian striding to the right, s = his height
  g.save(); g.strokeStyle = color; g.fillStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
  const hd = s * 0.1; g.beginPath(); g.arc(x + s * 0.02, y - s * 0.43, hd, 0, 7); g.fill();
  g.lineWidth = s * 0.1; g.beginPath(); g.moveTo(x, y - s * 0.3); g.lineTo(x - s * 0.04, y + s * 0.02); g.stroke();         // body
  g.lineWidth = s * 0.075; g.beginPath(); g.moveTo(x - s * 0.04, y + s * 0.02); g.lineTo(x + s * 0.1, y + s * 0.2); g.lineTo(x + s * 0.12, y + s * 0.45); g.stroke();   // front leg
  g.beginPath(); g.moveTo(x - s * 0.04, y + s * 0.02); g.lineTo(x - s * 0.15, y + s * 0.22); g.lineTo(x - s * 0.24, y + s * 0.44); g.stroke();                      // back leg
  g.lineWidth = s * 0.065; g.beginPath(); g.moveTo(x, y - s * 0.26); g.lineTo(x + s * 0.16, y - s * 0.1); g.stroke();                                                  // arms
  g.beginPath(); g.moveTo(x, y - s * 0.26); g.lineTo(x - s * 0.14, y - s * 0.08); g.stroke();
  g.restore();
}
function child(g, x, y, s) {   // a standing child, s = his height
  g.save(); g.strokeStyle = C.black; g.fillStyle = C.black; g.lineCap = 'round';
  g.beginPath(); g.arc(x, y - s * 0.38, s * 0.13, 0, 7); g.fill();
  g.lineWidth = s * 0.13; g.beginPath(); g.moveTo(x, y - s * 0.22); g.lineTo(x, y + s * 0.08); g.stroke();
  g.lineWidth = s * 0.09; g.beginPath(); g.moveTo(x, y + s * 0.08); g.lineTo(x - s * 0.1, y + s * 0.42); g.moveTo(x, y + s * 0.08); g.lineTo(x + s * 0.1, y + s * 0.42); g.stroke();
  g.restore();
}
function bentArrow(g, W, H, dir) {   // the curve arrow: up from the foot of the sign, bending to `dir` (+1 right, -1 left), with a head
  g.save(); g.translate(W / 2, H / 2); g.scale(dir, 1); g.strokeStyle = C.black; g.fillStyle = C.black; g.lineCap = 'butt'; g.lineJoin = 'miter';
  const k = W / 288; g.lineWidth = 26 * k;
  g.beginPath(); g.moveTo(-18 * k, 78 * k); g.lineTo(-18 * k, 14 * k); g.quadraticCurveTo(-18 * k, -34 * k, 26 * k, -34 * k); g.stroke();
  g.beginPath(); g.moveTo(24 * k, -72 * k); g.lineTo(76 * k, -34 * k); g.lineTo(24 * k, 4 * k); g.closePath(); g.fill();
  g.restore();
}
function crossRoads(g, W, H, tee) {   // a road ending on another (T) or crossing it: a stem, a bar across
  const k = W / 288; g.save(); g.translate(W / 2, H / 2); g.strokeStyle = C.black; g.lineCap = 'butt'; g.lineWidth = 28 * k;
  g.beginPath(); g.moveTo(0, 82 * k); g.lineTo(0, (tee ? -34 : -80) * k); g.moveTo(-76 * k, -34 * k); g.lineTo(76 * k, -34 * k); g.stroke(); g.restore();
}
function roadLines(g, W, H, bridge) {   // two road edges that pinch in (the road narrows), with the parapets of a bridge where it does
  const k = W / 288; g.save(); g.translate(W / 2, H / 2); g.strokeStyle = C.black; g.fillStyle = C.black; g.lineCap = 'butt'; g.lineWidth = 17 * k;
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(s * 66 * k, 82 * k); g.quadraticCurveTo(s * 64 * k, 20 * k, s * 34 * k, -2 * k); g.lineTo(s * 34 * k, -72 * k); g.stroke();
    if (bridge) { g.fillRect(s > 0 ? 40 * k : -80 * k, -28 * k, 40 * k, 22 * k); }
  }
  if (bridge) { g.lineWidth = 12 * k; g.beginPath(); g.moveTo(-40 * k, -10 * k); g.lineTo(40 * k, -10 * k); g.stroke(); }
  g.restore();
}
function plane(g, x, y, s) {   // an airliner seen from above, pointing up
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = C.white;
  g.beginPath(); g.moveTo(0, -0.5); g.quadraticCurveTo(0.06, -0.46, 0.06, -0.3); g.lineTo(0.06, -0.08); g.lineTo(0.5, 0.16); g.lineTo(0.5, 0.24); g.lineTo(0.06, 0.12);
  g.lineTo(0.05, 0.34); g.lineTo(0.2, 0.46); g.lineTo(0.2, 0.52); g.lineTo(0, 0.47); g.lineTo(-0.2, 0.52); g.lineTo(-0.2, 0.46); g.lineTo(-0.05, 0.34);
  g.lineTo(-0.06, 0.12); g.lineTo(-0.5, 0.24); g.lineTo(-0.5, 0.16); g.lineTo(-0.06, -0.08); g.lineTo(-0.06, -0.3); g.quadraticCurveTo(-0.06, -0.46, 0, -0.5); g.fill();
  g.restore();
}

// ---------------------------------------------------------------- the faces. Each paints its cell (0..W, 0..H) and the margin GUT round it
const bg = (g, W, H, col) => { g.fillStyle = col; g.fillRect(-GUT, -GUT, W + 2 * GUT, H + 2 * GUT); };
const FACES = {
  stop(g, W, H) {
    bg(g, W, H, C.red); const R = W / 2 / Math.cos(Math.PI / 8), oct = ngon(8, W / 2, H / 2, R, Math.PI / 8);
    border(g, () => poly(g, scaled(oct, 0.9, W / 2, H / 2)), C.white, W * 0.028);
    // the word is fitted to the room inside the white rim (the octagon's flat sides are 0.9 W apart; the rim is 0.03 W wide; some air each side), not just given a size
    const sp = W * 0.012, size = fit(g, 'PARE', W * 0.68 - 3 * sp, W * 0.34, BOLD, 900);
    text(g, 'PARE', W / 2, H / 2 + size * 0.03, size, C.white, BOLD, 900, sp);
  },
  yield(g, W, H) {   // CEDA EL PASO: a white triangle point down with a wide red border
    bg(g, W, H, C.white); const T = [[0, 0], [W, 0], [W / 2, H]];
    g.fillStyle = C.red; poly(g, scaled(T, 0.97, W / 2, H * 0.36)); g.fill();
    g.fillStyle = C.white; poly(g, scaled(T, 0.64, W / 2, H * 0.34)); g.fill();
    text(g, 'CEDA EL', W / 2, H * 0.25, W * 0.1, C.red, FONT, 700, 1); text(g, 'PASO', W / 2, H * 0.37, W * 0.1, C.red, FONT, 700, 1);
  },
  noentry(g, W, H) {
    bg(g, W, H, C.white); g.fillStyle = C.red; g.beginPath(); g.arc(W / 2, H / 2, W * 0.46, 0, 7); g.fill();
    g.fillStyle = C.white; rrect(g, W * 0.17, H * 0.41, W * 0.66, H * 0.18, W * 0.012); g.fill();
  },
  nopark(g, W, H) {   // PROHIBIDO ESTACIONAR: blue, a red ring and slash, an E
    bg(g, W, H, C.white); g.fillStyle = C.blue; g.beginPath(); g.arc(W / 2, H / 2, W * 0.46, 0, 7); g.fill();
    text(g, 'E', W / 2, H / 2 + 6, W * 0.52, C.white, BOLD, 900);
    g.strokeStyle = C.red; g.lineWidth = W * 0.085; g.beginPath(); g.arc(W / 2, H / 2, W * 0.4, 0, 7); g.stroke();
    g.lineWidth = W * 0.085; g.lineCap = 'butt'; const d = W * 0.4 * Math.SQRT1_2; g.beginPath(); g.moveTo(W / 2 - d, H / 2 - d); g.lineTo(W / 2 + d, H / 2 + d); g.stroke();
  },
  one(g, W, H, dir) {   // UNA VÍA: black, a white arrow with the words in its shaft
    bg(g, W, H, C.black); const k = H / 128;
    border(g, () => rrect(g, 11 * k, 11 * k, W - 22 * k, H - 22 * k, 10 * k), C.white, 3.5 * k);
    g.save(); g.translate(W / 2, H / 2); g.scale(dir, 1); g.fillStyle = C.white;
    const hw = W * 0.4, sh = 24 * k, head = 46 * k, hl = 72 * k;   // shaft half-height, head half-height, head length
    g.beginPath(); g.moveTo(-hw, -sh); g.lineTo(hw - hl, -sh); g.lineTo(hw - hl, -head); g.lineTo(hw, 0); g.lineTo(hw - hl, head); g.lineTo(hw - hl, sh); g.lineTo(-hw, sh); g.closePath(); g.fill();
    g.restore(); text(g, 'UNA VÍA', W / 2 - dir * hl * 0.3, H / 2 + 2 * k, 34 * k, C.black, FONT, 700, 2 * k);
  },
  speed(g, W, H, v) {   // VELOCIDAD MÁXIMA 50 km/h
    bg(g, W, H, C.white);
    border(g, () => rrect(g, 13, 13, W - 26, H - 26, 14), C.black, 7);
    text(g, 'VELOCIDAD', W / 2, H * 0.135, W * 0.145, C.black, FONT, 700, 1); text(g, 'MÁXIMA', W / 2, H * 0.235, W * 0.145, C.black, FONT, 700, 1);
    text(g, String(v), W / 2, H * 0.52, W * (v >= 100 ? 0.5 : 0.62), C.black, BOLD, 900);
    text(g, 'KM/H', W / 2, H * 0.84, W * 0.2, C.black, FONT, 700, 3);
  },
  warn(g, W, H, draw) {   // the yellow diamond (the plate is a square stood on its corner, so its rim runs along the diamond), black rim, a pictogram
    bg(g, W, H, C.yellow); const D = [[W / 2, 0], [W, H / 2], [W / 2, H], [0, H / 2]];
    border(g, () => poly(g, scaled(D, 0.87, W / 2, H / 2)), C.black, W * 0.026);
    g.save(); g.translate(W / 2, H / 2); g.scale(0.74, 0.74); g.translate(-W / 2, -H / 2); draw(g, W, H); g.restore();
  },
  ped(g, W, H) { walker(g, W * 0.47, H * 0.5, H * 0.56); },
  school(g, W, H) {
    bg(g, W, H, C.lime); const pent = [[0, 1], [1, 1], [1, 0.28], [0.5, 0], [0, 0.28]].map(([x, y]) => [x * W, y * H]);
    border(g, () => poly(g, scaled(pent, 0.9, W / 2, H * 0.58)), C.black, 7);
    walker(g, W * 0.4, H * 0.46, H * 0.36); child(g, W * 0.62, H * 0.5, H * 0.27);
    text(g, 'ESCUELA', W / 2, H * 0.8, W * 0.17, C.black, FONT, 700, 1.5);
  },
  curve(g, W, H, dir) { bentArrow(g, W, H, dir); },
  narrow(g, W, H) { roadLines(g, W, H, false); },
  tee(g, W, H) { crossRoads(g, W, H, true); },
  cross(g, W, H) { crossRoads(g, W, H, false); },
  bridge(g, W, H) { roadLines(g, W, H, true); },
  hospital(g, W, H) {
    bg(g, W, H, C.blue); border(g, () => rrect(g, 13, 13, W - 26, H - 26, 16), C.white, 5);
    g.fillStyle = C.white; rrect(g, W * 0.2, H * 0.12, W * 0.6, W * 0.6, 12); g.fill();
    text(g, 'H', W / 2, H * 0.12 + W * 0.31, W * 0.5, C.blue, BOLD, 900);
    text(g, 'HOSPITAL', W / 2, H * 0.82, fit(g, 'HOSPITAL', W * 0.8, W * 0.2), C.white, FONT, 700, 1.5);
  },
  airport(g, W, H) {
    bg(g, W, H, C.blue); border(g, () => rrect(g, 13, 13, W - 26, H - 26, 16), C.white, 5);
    g.save(); g.translate(W / 2, H * 0.4); g.rotate(Math.PI / 4); plane(g, 0, 0, W * 0.5); g.restore();
    text(g, 'AEROPUERTO', W / 2, H * 0.84, fit(g, 'AEROPUERTO', W * 0.84, W * 0.15), C.white, FONT, 700, 1.5);
  },
  town(g, W, H, name) {   // the board at the edge of a quarter: BIENVENIDOS A, and its name (green, a white rim)
    bg(g, W, H, '#0b6a3b'); border(g, () => rrect(g, 12, 12, W - 24, H - 24, 16), C.white, 6);
    text(g, 'BIENVENIDOS A', W / 2, H * 0.24, W * 0.075, C.white, FONT, 600, 3);
    const size = fit(g, name, W * 0.84, H * 0.4, FONT, 700); text(g, name, W / 2, H * 0.56, size, C.white, FONT, 700, 2);
    g.fillStyle = C.white; g.fillRect(W * 0.1, H * 0.8, W * 0.8, 3);
    text(g, 'LA HABANA', W / 2, H * 0.89, W * 0.05, C.white, FONT, 400, 4);
  },
  pole(g, W, H, R) {   // galvanised steel: vertical streaks, a little rust low down
    bg(g, W, H, '#a9afb4'); for (let i = 0; i < 90; i++) { const x = R() * W, a = 0.04 + R() * 0.12; g.fillStyle = R() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(40,45,50,${a})`; g.fillRect(x, 0, 0.8 + R() * 2.2, H); }
    const gr = g.createLinearGradient(0, H, 0, H * 0.86); gr.addColorStop(0, 'rgba(120,70,35,0.3)'); gr.addColorStop(1, 'rgba(120,70,35,0)'); g.fillStyle = gr; g.fillRect(0, H * 0.86, W, H * 0.14);
    for (let i = 0; i < 24; i++) { g.fillStyle = `rgba(110,60,30,${0.15 + R() * 0.3})`; g.fillRect(R() * W, H * (0.88 + R() * 0.12), 1 + R() * 2, 1 + R() * 5); }
  },
  back(g, W, H, R) {   // the back of a plate: bare aluminium, brushed, with stamped and stained marks
    bg(g, W, H, '#a4a9ad'); for (let i = 0; i < 120; i++) { const y = R() * H, a = 0.03 + R() * 0.09; g.fillStyle = R() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(50,55,60,${a})`; g.fillRect(0, y, W, 0.6 + R() * 1.6); }
    for (let i = 0; i < 40; i++) { const x = R() * W, y = R() * H, r = 3 + R() * 12, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(80,66,52,${0.05 + R() * 0.09})`); gr.addColorStop(1, 'rgba(80,66,52,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    g.fillStyle = 'rgba(40,40,40,0.35)'; g.font = `700 ${H * 0.06}px ${FONT}`; g.textAlign = 'left'; g.fillText('1968', W * 0.08, H * 0.92);
  },
};

// ---------------------------------------------------------------- weathering
function weather(g, W, H, R, o = {}) {
  const dirt = o.dirt ?? 1;
  // road grime thrown up from below, and a dirtier edge
  let gr = g.createLinearGradient(0, H, 0, H * 0.5); gr.addColorStop(0, `rgba(70,56,36,${0.3 * dirt})`); gr.addColorStop(1, 'rgba(70,56,36,0)'); g.fillStyle = gr; g.fillRect(-GUT, H * 0.5, W + 2 * GUT, H * 0.5 + GUT);
  for (const [x0, y0, x1, y1] of [[0, 0, 0.07, 0], [1, 0, 0.93, 0], [0, 0, 0, 0.07], [0, 1, 0, 0.93]]) {
    gr = g.createLinearGradient(x0 * W, y0 * H, x1 * W, y1 * H); gr.addColorStop(0, `rgba(40,32,20,${0.22 * dirt})`); gr.addColorStop(1, 'rgba(40,32,20,0)');
    g.fillStyle = gr; g.fillRect(-GUT, -GUT, W + 2 * GUT, H + 2 * GUT);
  }
  // rain streaks running down from the top
  for (let i = 0, n = 3 + ((R() * 5) | 0); i < n; i++) { const x = R() * W, len = H * (0.15 + R() * 0.4); gr = g.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, `rgba(50,42,30,${0.1 * dirt})`); gr.addColorStop(1, 'rgba(50,42,30,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + R() * 6, len); }
  // specks, light and dark
  for (let i = 0, n = (W * H) / 380; i < n; i++) { const dark = R() < 0.72, a = 0.04 + R() * 0.13; g.fillStyle = dark ? `rgba(30,24,16,${a})` : `rgba(255,255,255,${a * 0.8})`; g.beginPath(); g.arc(R() * W, R() * H, 0.5 + R() * 1.7, 0, 7); g.fill(); }
  // scratches
  g.lineCap = 'round';
  for (let i = 0, n = 3 + ((R() * 5) | 0); i < n; i++) { const x = R() * W, y = R() * H, a = R() * Math.PI, l = 12 + R() * 70; g.strokeStyle = `rgba(255,255,255,${0.1 + R() * 0.2})`; g.lineWidth = 0.7 + R(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  // rust bleeding from a few bolt holes and chipped edges
  for (let i = 0, n = (R() * 3) | 0; i < n; i++) {
    const x = R() < 0.5 ? W * (0.1 + R() * 0.2) : W * (0.7 + R() * 0.2), y = H * (0.04 + R() * 0.12), r = 8 + R() * 24;
    gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(120,62,28,${0.3 + R() * 0.2})`); gr.addColorStop(1, 'rgba(120,62,28,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r * 2.2);
  }
  // the sun has taken some of the colour out, most at the top
  gr = g.createLinearGradient(0, 0, W * 0.4, H); gr.addColorStop(0, `rgba(255,240,215,${0.11 * (o.fade ?? 1)})`); gr.addColorStop(1, 'rgba(255,240,215,0)'); g.fillStyle = gr; g.fillRect(-GUT, -GUT, W + 2 * GUT, H + 2 * GUT);
}

// ---------------------------------------------------------------- the kinds
const PLATE = (shape, w, h, cell, face, ...args) => ({ shape, w, h, cell, face, args });
/** Every kind of sign: its plate (shape, width and height in metres), the size of its cell in pixels, and the face to paint. */
export const SIGNS = {
  stop: PLATE('oct', 0.76, 0.76, [384, 384], 'stop'),
  yield: PLATE('tri', 0.94, 0.82, [432, 376], 'yield'),
  noentry: PLATE('disc', 0.72, 0.72, [320, 320], 'noentry'),
  nopark: PLATE('disc', 0.64, 0.64, [320, 320], 'nopark'),
  oneL: PLATE('rect', 0.92, 0.31, [384, 128], 'one', -1),
  oneR: PLATE('rect', 0.92, 0.31, [384, 128], 'one', 1),
  ped: PLATE('dia', 0.92, 0.92, [288, 288], 'warn', FACES.ped),
  school: PLATE('pent', 0.8, 0.8, [320, 320], 'school'),
  curveL: PLATE('dia', 0.92, 0.92, [288, 288], 'warn', (g, W, H) => FACES.curve(g, W, H, -1)),
  curveR: PLATE('dia', 0.92, 0.92, [288, 288], 'warn', (g, W, H) => FACES.curve(g, W, H, 1)),
  narrow: PLATE('dia', 0.92, 0.92, [288, 288], 'warn', FACES.narrow),
  bridge: PLATE('dia', 0.92, 0.92, [288, 288], 'warn', FACES.bridge),
  tjunc: PLATE('dia', 0.92, 0.92, [288, 288], 'warn', FACES.tee),
  xjunc: PLATE('dia', 0.92, 0.92, [288, 288], 'warn', FACES.cross),
  hospital: PLATE('rect', 0.5, 0.66, [256, 340], 'hospital'),
  airport: PLATE('rect', 0.66, 0.66, [320, 320], 'airport'),
};
for (const v of SPEEDS) SIGNS[`speed${v}`] = PLATE('rect', 0.6, 0.76, [256, 320], 'speed', v);
/** Where the plate's centre and the pole's top stand, by kind: the plate's lower edge hangs at 2.1 m over the pavement. */
export const BOTTOM = 2.1;
export const NAME_PLATE = { w: 0.92, h: 0.2, cell: [360, 80] };

/**
 * Paints the atlas. Returns { texture, uv: { kind: [u0, v0, du, dv] }, metal: { pole, back } (the same, for the steel), hasText }; each cell is its kind's whole face,
 * u0 v0 the lower left corner, so a plate's own 0..1 coordinates map straight into it.
 */
export const TOWN_PLATE = { w: 1.3, h: 0.73, cell: [512, 288] };
export function makeAtlas(towns = []) {
  // the boards at the edge of each quarter get a kind of their own, `town:NAME`
  for (const t of towns) SIGNS[`town:${t}`] = PLATE('rect', TOWN_PLATE.w, TOWN_PLATE.h, TOWN_PLATE.cell, 'town', t);
  const items = [...Object.entries(SIGNS).map(([k, s]) => ({ key: k, size: s.cell, paint: (g, W, H, R) => { const f = FACES[s.face]; f(g, W, H, ...(s.args.length ? s.args : [R])); weather(g, W, H, R, { dirt: k === 'stop' ? 0.9 : 1 }); } })),
    { key: 'pole', size: [64, 256], paint: (g, W, H, R) => FACES.pole(g, W, H, R) }, { key: 'back', size: [256, 256], paint: (g, W, H, R) => FACES.back(g, W, H, R) }];
  // shelf packing, the tallest first
  items.sort((a, b) => b.size[1] - a.size[1]);
  const AW = 2048; let x = GUT, y = GUT, row = 0;
  for (const it of items) {
    const [w, h] = it.size;
    if (x + w + GUT > AW) { x = GUT; y += row + 2 * GUT; row = 0; }
    it.at = [x, y]; x += w + 2 * GUT; row = Math.max(row, h);
  }
  const AH = Math.pow(2, Math.ceil(Math.log2(y + row + GUT)));
  const c = document.createElement('canvas'); c.width = AW; c.height = AH;
  const g = c.getContext('2d'), uv = {}; let seed = 7;
  g.fillStyle = '#8a8f94'; g.fillRect(0, 0, AW, AH);
  for (const it of items) {
    const [w, h] = it.size, [px, py] = it.at;
    g.save(); g.translate(px, py); g.beginPath(); g.rect(-GUT, -GUT, w + 2 * GUT, h + 2 * GUT); g.clip();
    it.paint(g, w, h, rng((seed += 7919)));
    g.restore();
    uv[it.key] = [px / AW, 1 - (py + h) / AH, w / AW, h / AH];
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true;
  return { texture, uv, canvas: c, metal: { pole: uv.pole, back: uv.back } };
}

/** The street-name plates: one cell for each name (blue enamel, a white rim, the name in white capitals). Returns { texture, uv: Map(name -> [u0, v0, du, dv]) }. */
export function makeNameAtlas(names) {
  const [W, H] = NAME_PLATE.cell, AW = 2048, cols = Math.floor((AW - GUT) / (W + 2 * GUT)), rows = Math.ceil(names.length / cols) || 1, gridH = GUT + rows * (H + 2 * GUT), AH = gridH + 256 + 2 * GUT;
  const c = document.createElement('canvas'); c.width = AW; c.height = AH;
  const g = c.getContext('2d'), uv = new Map(); g.fillStyle = C.navy; g.fillRect(0, 0, AW, AH);
  // (the pole and the back of the plates are in this atlas too: a blade's own geometry looks them up here)
  const metal = {};
  [['pole', 64, GUT], ['back', 256, GUT + 64 + 2 * GUT]].forEach(([k, w, x], i) => {
    const y = gridH + GUT; g.save(); g.translate(x, y); g.beginPath(); g.rect(-GUT, -GUT, w + 2 * GUT, 256 + 2 * GUT); g.clip(); FACES[k](g, w, 256, rng(77 + i)); g.restore();
    metal[k] = [x / AW, 1 - (y + 256) / AH, w / AW, 256 / AH];
  });
  names.forEach((name, i) => {
    const px = GUT + (i % cols) * (W + 2 * GUT), py = GUT + Math.floor(i / cols) * (H + 2 * GUT), R = rng(1000 + i * 131);
    g.save(); g.translate(px, py); g.beginPath(); g.rect(-GUT, -GUT, W + 2 * GUT, H + 2 * GUT); g.clip();
    bg(g, W, H, C.navy); border(g, () => rrect(g, 6, 6, W - 12, H - 12, 6), C.white, 2.4);
    const size = fit(g, name, W - 40, H * 0.58, FONT, 700); text(g, name, W / 2, H / 2 + 3, size, C.white, FONT, 700, 1.2);
    weather(g, W, H, R, { dirt: 0.8, fade: 0.8 });
    g.restore(); uv.set(name, [px / AW, 1 - (py + H) / AH, W / AW, H / AH]);
  });
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true;
  return { texture, uv, canvas: c, capacity: cols * rows, metal };
}
