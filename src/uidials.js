// What the interface (uistyles.js) paints on canvas: the speedometer, the minimap's rim, the map's scale bar and north mark, and the map's colours.
// All of it in the main menu's language: hairlines, small gold diamonds, ivory Oswald figures, no discs and no boxes.
const IVORY = '#efe3c6', GOLD = '#f6d98e', RED = '#ee4a5f';
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const iv = (a) => `rgba(239,227,198,${a})`, br = (a) => `rgba(217,164,65,${a})`, dk = (a) => `rgba(8,5,3,${a})`;

/** Centred (or left / right) type with letter-spacing in px; a soft shadow keeps it readable over a bright street. */
function type(g, text, x, y, { size = 10, weight = 600, color = IVORY, track = 0, align = 'center', font = 'Oswald, "Arial Narrow", sans-serif', glow = 0 } = {}) {
  g.save(); g.font = `${weight} ${size}px ${font}`; g.letterSpacing = `${track}px`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color;
  const X = align === 'center' ? x + track / 2 : align === 'right' ? x + track : x;
  g.shadowColor = dk(0.95); g.shadowBlur = 5; g.shadowOffsetY = 1; g.fillText(text, X, y);
  if (glow) { g.shadowColor = `rgba(246,200,110,${glow})`; g.shadowBlur = 16; g.shadowOffsetY = 0; g.fillText(text, X, y); }
  g.restore();
}
/** The menu's marker. */
function diamond(g, x, y, r, { fill = GOLD, stroke = null, glow = 0.8 } = {}) {
  g.save(); g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath();
  g.shadowColor = glow ? `rgba(242,193,78,${glow})` : dk(0.8); g.shadowBlur = glow ? 14 : 4;
  if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); } g.restore();
}
function line(g, x0, y0, x1, y1, color, w = 1, glow = 0) {
  g.save(); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.strokeStyle = color; g.lineWidth = w; if (glow) { g.shadowColor = `rgba(242,193,78,${glow})`; g.shadowBlur = 12; } g.stroke(); g.restore();
}
/** A line that fades out: [stop, alpha] pairs along it, in the colour r,g,b. */
function fade(g, x0, y0, x1, y1, rgb, stops, w = 1) { const l = g.createLinearGradient(x0, y0, x1, y1); for (const [t, a] of stops) l.addColorStop(t, `rgba(${rgb},${a})`); line(g, x0, y0, x1, y1, l, w); }
/** The breath of shade a dial stands on: no edge, darkest in the middle. */
function shade(g, x, y, rx, ry, a = 0.5) {
  g.save(); g.translate(x, y); g.scale(1, ry / rx); const s = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  s.addColorStop(0, dk(a)); s.addColorStop(0.55, dk(a * 0.72)); s.addColorStop(1, dk(0)); g.fillStyle = s; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
}
/** What is lit of the engine's speed, along a run of 0..1: `draw(from, to, colour)`; its last eighth is the red zone. */
function revs(f, draw) {
  const Z = 7 / 8, k = clamp(f, 0, 1);
  if (k > 0) draw(0, Math.min(k, Z), GOLD); if (k > Z) draw(Z, k, RED);
}
const gearColor = (d) => (d.shift ? '#ff7a6b' : d.pull ? GOLD : 'rgba(246,217,142,.6)');

// ================================================================ the speedometer: the main menu's right-hand rail, standing up
// Painted in its own units (`box`); hud.js scales the canvas. d: { v, top, f, gear, shift, pull, unit, hp }
//   v: speed in `unit`, top: the scale's end, f: engine speed 0..1, hp: the car's state 0..1
const RX = 122, RY = 172, RH = 156, SS = 2.4, plates = new Map();
/** What does not move: the shade, the rail, its marks and figures (the one the diamond is passing, `near`, is brighter), the tracks. */
function plate(g, top, unit, near) {
  shade(g, 92, 118, 84, 118, 0.62);
  fade(g, RX, RY + 10, RX, RY - RH - 10, '217,164,65', [[0, 0], [0.1, 0.9], [0.9, 0.9], [1, 0]]);
  for (let v = 0; v <= top; v += 10) { const M = v % 20 === 0, y = RY - RH * v / top; line(g, RX, y, RX - (M ? 9 : 5), y, M ? iv(0.9) : iv(0.45)); if (M) type(g, v, RX - 15, y, { size: v === near ? 12 : 10, weight: v === near ? 600 : 500, align: 'right', color: v === near ? '#fff6d6' : iv(0.7) }); }
  line(g, RX + 14, RY, RX + 14, RY - RH * 7 / 8, iv(0.2), 1.2); line(g, RX + 14, RY - RH * 7 / 8, RX + 14, RY - RH, 'rgba(238,74,95,.45)', 1.2);
  line(g, 50, 194, 50, 218, br(0.5)); type(g, unit, RX + 14, 224, { size: 8, track: 3, align: 'right', color: GOLD }); line(g, 58, 224, 92, 224, iv(0.22), 1.4);
}
export const DIAL = { box: [150, 236], scale: SS, draw(g, d) {
  const y = RY - RH * clamp(d.v / d.top, 0, 1.01), n = Math.round(d.v / 20) * 20, near = n <= d.top && Math.abs(RY - RH * n / d.top - y) < 9 ? n : -1, id = `${d.unit}${near}`;
  let p = plates.get(id);   // (painted once each: ten or so per unit, a small canvas)
  if (!p) { p = document.createElement('canvas'); p.width = 150 * SS; p.height = 236 * SS; const c = p.getContext('2d'); c.scale(SS, SS); plate(c, d.top, d.unit, near); if (document.fonts.status === 'loaded') plates.set(id, p); }
  g.drawImage(p, 0, 0, 150, 236);
  line(g, RX, RY, RX, y, GOLD, 2, 0.9); diamond(g, RX, y, 5.5);
  revs(d.f, (a, b, col) => line(g, RX + 14, RY - RH * a, RX + 14, RY - RH * b, col, 2.4));
  type(g, d.gear, 34, 206, { size: 24, color: gearColor(d) }); type(g, Math.round(d.v), RX + 14, 201, { size: 38, align: 'right', glow: 0.3 });
  if (d.hp > 0) line(g, 58, 224, 58 + 34 * d.hp, 224, d.hp < 0.35 ? RED : IVORY, 1.6);   // (the car's state: a hairline that shortens, red when it is about to give up)
} };

// ================================================================ the minimap's rim (232 units; the map's edge is at r = 88.6)
/** A soft dark edge, and a hairline brightest at the top that fades towards the bottom. */
export function drawRim(g) {
  const s = g.createRadialGradient(116, 116, 84, 116, 116, 100); s.addColorStop(0, dk(0)); s.addColorStop(0.3, dk(0.85)); s.addColorStop(1, dk(0)); g.fillStyle = s; g.beginPath(); g.arc(116, 116, 100, 0, TAU); g.arc(116, 116, 84, 0, TAU, true); g.fill();
  const c = g.createConicGradient(-Math.PI / 2, 116, 116); c.addColorStop(0, 'rgba(246,217,142,1)'); c.addColorStop(0.25, br(0.55)); c.addColorStop(0.5, br(0.12)); c.addColorStop(0.75, br(0.55)); c.addColorStop(1, 'rgba(246,217,142,1)');
  g.beginPath(); g.arc(116, 116, 89, 0, TAU); g.strokeStyle = c; g.lineWidth = 1.2; g.stroke();
}

// ================================================================ the map's furniture: a hairline scale and a north mark, no plates under them
/** x, y: the scale's left end; `text` is the length of `bar` px. */
export function drawScale(g, x, y, bar, text, ink = INK) {
  g.save(); g.shadowColor = ink.halo; g.shadowBlur = 6; line(g, x, y, x + bar, y, ink.line, 1.4); for (const p of [0, 0.5, 1]) line(g, x + bar * p, y - (p === 0.5 ? 3 : 6), x + bar * p, y, ink.line, 1.4); g.restore();
  label(g, text, x + bar + 10, y - 3, 12, 'left');
}
export function drawNorth(g, x, y, ink = INK) {
  g.save(); g.translate(x, y); g.shadowColor = ink.halo; g.shadowBlur = 8;
  g.strokeStyle = ink.line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 26); g.lineTo(0, -20); g.moveTo(-16, 3); g.lineTo(16, 3); g.stroke();
  g.fillStyle = ink.line; g.beginPath(); g.moveTo(0, -24); g.lineTo(4.5, 3); g.lineTo(0, 0); g.lineTo(-4.5, 3); g.closePath(); g.fill(); g.restore(); label(g, 'N', x, y - 34, 14, 'center');
}
/** Words on the map: ivory gold with a halo of the dark. */
export function label(g, text, x, y, size = 12, align = 'left', ink = INK) {
  g.save(); g.font = `600 ${size}px Oswald, sans-serif`; g.letterSpacing = '1px'; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = ink.halo; g.lineWidth = 3.5; g.strokeText(text, x, y); g.fillStyle = ink.line; g.fillText(text, x, y); g.restore();
}

// ================================================================ the map's colours: the island in the dark, printed in the menu's own ivory and gold (atlas.js draws with them)
// ink: city, water, district, town, street, region, mark (words), halo (round them), line (scale, north, pins), dot (the disc of a symbol)
export const INK = { city: '#f6ead0', water: '#b9a988', waterHalo: 'rgba(8,5,3,.6)', district: '#f6d98e', town: '#e6d3aa', street: '#d9c79d', region: '#a79a82', mark: '#efe3c6', halo: 'rgba(12,8,5,.88)', line: '#f6d98e', dot: '#17100a' };
export const NOIR = { deep: [8, 8, 9], shallow: [15, 14, 14], reef: [24, 22, 20], lake: [13, 12, 12], beach: [58, 53, 46], low: [36, 33, 30], mid: [32, 29, 26], high: [44, 40, 36], peak: [66, 60, 53], coast: [120, 106, 84],
    urban: '#23201d', block: '#2c2825', plaza: '#3c342a', green: '#2b2d24', bld: '#3e3934', bldEdge: '#1b1816', street: '#7b7264', streetCase: '#131110', avenue: '#b5a88f', avenueCase: '#171412', major: '#f0c25e', majorCase: '#1e1508', minor: '#a3967d', minorCase: '#171412', rural: '#756c5e', ruralCase: '#171412', dirt: '#5f5443', runway: '#1c1a18', apron: '#38332e', rail: '#0d0907', railTie: '#9b8a69', bridge: '#0d0907' };
/** The same for the minimap, the streets a step brighter so they read at speed. */
export const NOIR_RADAR = { ...NOIR, street: NOIR.avenue, avenue: '#f3e8cc', minor: '#f3e8cc', rural: NOIR.minor };
