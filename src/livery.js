// Paint schemes that are painted ON the body of a car, not laid over it: the black and white patrol car (white doors, white roof, the badge, POLICÍA, the numbers).
// The scheme is drawn once on canvases (one for each side of the car, one for the top) and projected onto the body paint from the car's own coordinates in the shader,
// so it follows every curve of the doors and the roof, takes the same clear coat and reflections as the paint around it, and moves with the door when it swings.
// carkit.js asks for `paint(base, offset)` for the body paint (the driver's door has its own coordinates: `offset` is its hinge) and `far(...)` for the far model's vertex colours.
import * as THREE from 'three';

const PPM = 2048 / 5.6;                           // pixels per metre on the side canvases: the car's length (z from -2.8 to 2.8) across, its height (y 0 to 1.4) up
const SIDE_W = 2048, SIDE_H = Math.round(1.4 * PPM);
const TOP_W = Math.round(2.0 * 200), TOP_H = Math.round(5.6 * 200);   // the top canvas: x from +1 to -1 across, z from -2.8 (bottom) to 2.8 (top), 200 px/m
const WHITE = '#e7e3d7', BLACK = '#131417', GOLD = '#c9a227', RED = '#a8222b';

// where the white is, in the car's coordinates (the doors lie between the wheel arches; the roof is the flat of the cabin)
const DOORS = { z0: -1.15, z1: 0.92, y0: 0.395, y1: 0.965 };
const ROOF = { x: 0.7, z0: -0.86, z1: 0.68 };

function rounded(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r[0], y); g.lineTo(x + w - r[1], y); g.arcTo(x + w, y, x + w, y + r[1], r[1]); g.lineTo(x + w, y + h - r[2]);
  g.arcTo(x + w, y + h, x + w - r[2], y + h, r[2]); g.lineTo(x + r[3], y + h); g.arcTo(x, y + h, x, y + h - r[3], r[3]); g.lineTo(x, y + r[0]);
  g.arcTo(x, y, x + r[0], y, r[0]); g.closePath();
}
const rnd = (() => { let s = 12345; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();   // (the same dirt every time)

/** Dirt on a white panel: the lower edge goes grey, with a few fine rain streaks and specks. */
function weather(g, x, y, w, h) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const grd = g.createLinearGradient(0, y + h, 0, y + h - 0.16 * PPM);
  grd.addColorStop(0, 'rgba(78,66,48,0.5)'); grd.addColorStop(1, 'rgba(78,66,48,0)');
  g.fillStyle = grd; g.fillRect(x, y, w, h);
  for (let i = 0; i < 26; i++) {   // rain streaks down from the top edge and the trim
    const sx = x + rnd() * w, len = (0.04 + rnd() * 0.2) * PPM;
    const gr = g.createLinearGradient(0, y, 0, y + len); gr.addColorStop(0, 'rgba(110,100,82,0.16)'); gr.addColorStop(1, 'rgba(110,100,82,0)');
    g.fillStyle = gr; g.fillRect(sx, y, 1 + rnd() * 2, len);
  }
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(60,52,40,${0.04 + rnd() * 0.08})`; g.fillRect(x + rnd() * w, y + rnd() * h, 1 + rnd() * 1.5, 1 + rnd() * 1.5); }
  g.restore();
}

function shield(g, cx, cy, w, h) {
  g.save(); g.translate(cx, cy);
  g.beginPath(); g.moveTo(-w / 2, -h / 2); g.lineTo(w / 2, -h / 2); g.lineTo(w / 2, h * 0.12); g.quadraticCurveTo(w / 2, h * 0.42, 0, h / 2); g.quadraticCurveTo(-w / 2, h * 0.42, -w / 2, h * 0.12); g.closePath();
  g.fillStyle = GOLD; g.fill(); g.lineWidth = 0.012 * PPM; g.strokeStyle = BLACK; g.stroke();
  g.save(); g.clip(); g.fillStyle = RED; g.fillRect(-w / 2, -h / 2, w, h * 0.32); g.restore();   // the red band across the top, the star below it
  g.fillStyle = BLACK; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? w * 0.1 : w * 0.24; g.lineTo(Math.cos(a) * r, h * 0.14 + Math.sin(a) * r); }
  g.closePath(); g.fill(); g.restore();
}

/** One side of the car. `flip`: the right-hand side, seen from outside, has the car's front on the right: the same scheme, laid out the other way round and not mirrored. */
function sideCanvas(flip) {
  const c = document.createElement('canvas'); c.width = SIDE_W; c.height = SIDE_H;
  const g = c.getContext('2d'), X = (z) => (flip ? z + 2.8 : 2.8 - z) * PPM, Y = (y) => (1.4 - y) * PPM;
  // the white doors, one piece from the front door to the rear arch (the car's own panel gap between the doors shows through)
  const x0 = Math.min(X(DOORS.z0), X(DOORS.z1)), x1 = Math.max(X(DOORS.z0), X(DOORS.z1)), y0 = Y(DOORS.y1), y1 = Y(DOORS.y0), r = 0.06 * PPM;
  rounded(g, x0, y0, x1 - x0, y1 - y0, flip ? [r, r * 0.6, r * 0.6, r * 1.2] : [r * 0.6, r, r * 1.2, r * 0.6]);
  g.fillStyle = WHITE; g.fill();
  weather(g, x0, y0, x1 - x0, y1 - y0);
  // a thin black line under the white and a gold one over the black, like the stripes of the old cruisers
  g.fillStyle = GOLD; g.fillRect(x0 + 0.03 * PPM, y1 - 0.07 * PPM, x1 - x0 - 0.06 * PPM, 0.008 * PPM);
  // the badge on the front door
  shield(g, X(0.45), Y(0.68), 0.17 * PPM, 0.21 * PPM);
  // POLICÍA on the rear door, black block letters with PATRULLA under it
  g.save(); g.translate(X(-0.7), Y(0.7)); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `700 ${0.17 * PPM}px Oswald, "Arial Narrow", Arial, sans-serif`; g.fillStyle = BLACK;
  const m = g.measureText('POLICÍA').width, k = Math.min(1, (0.74 * PPM) / m); g.scale(k, 1); g.fillText('POLICÍA', 0, 0); g.restore();
  g.save(); g.translate(X(-0.7), Y(0.56)); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${0.055 * PPM}px Oswald, "Arial Narrow", Arial, sans-serif`; g.fillStyle = BLACK;
  if ('letterSpacing' in g) g.letterSpacing = `${0.012 * PPM}px`; g.fillText('PATRULLA', 0, 0); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** The roof and the boot lid, from above (front at the top, the car's left on the left): the white roof with its number, the number on the boot lid. */
function topCanvas() {
  const c = document.createElement('canvas'); c.width = TOP_W; c.height = TOP_H;
  const g = c.getContext('2d'), ppm = 200, X = (x) => (1 - x) * ppm, Z = (z) => (2.8 - z) * ppm;
  rounded(g, X(ROOF.x), Z(ROOF.z1), 2 * ROOF.x * ppm, (ROOF.z1 - ROOF.z0) * ppm, [0.16 * ppm, 0.16 * ppm, 0.12 * ppm, 0.12 * ppm]);
  g.fillStyle = WHITE; g.fill();
  g.save(); g.beginPath(); g.rect(X(ROOF.x), Z(ROOF.z1), 2 * ROOF.x * ppm, (ROOF.z1 - ROOF.z0) * ppm); g.clip();
  for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(60,52,40,${0.03 + rnd() * 0.07})`; g.fillRect(rnd() * TOP_W, rnd() * TOP_H, 1 + rnd() * 2, 1 + rnd() * 2); }
  g.restore();
  g.fillStyle = BLACK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${0.34 * ppm}px Oswald, "Arial Narrow", Arial, sans-serif`;
  g.fillText('07', X(0), Z(0.37));                                                  // on the roof, in front of the light bar
  g.save(); g.translate(X(0), Z(-1.95)); g.fillStyle = WHITE; g.font = `700 ${0.3 * ppm}px Oswald, "Arial Narrow", Arial, sans-serif`; g.fillText('07', 0, 0); g.restore();   // on the boot lid (read from behind, the front is up the screen: it stands the right way)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

let tex = null;
const made = new Map();
const textures = () => (tex ??= { left: sideCanvas(false), right: sideCanvas(true), top: topCanvas() });

const GLSL = /* glsl */ `
{
  vec3 ln = normalize(vLvN);
  float sw = smoothstep(0.45, 0.75, abs(ln.x)), tw = smoothstep(0.5, 0.8, ln.y);
  vec4 sc = vec4(0.0), tc = vec4(0.0);
  if (sw > 0.0) {
    float su = vLvP.x > 0.0 ? (2.8 - vLvP.z) / 5.6 : (vLvP.z + 2.8) / 5.6, sv = vLvP.y / 1.4;
    if (su > 0.0 && su < 1.0 && sv > 0.0 && sv < 1.0) { sc = vLvP.x > 0.0 ? texture2D(uLvL, vec2(su, sv)) : texture2D(uLvR, vec2(su, sv)); sc.a *= sw; }
  }
  if (tw > 0.0 && vLvP.y > 0.9) {
    float tu = (1.0 - vLvP.x) / 2.0, tv = (vLvP.z + 2.8) / 5.6;
    if (tu > 0.0 && tu < 1.0 && tv > 0.0 && tv < 1.0) { tc = texture2D(uLvT, vec2(tu, tv)); tc.a *= tw; }
  }
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, sc.rgb, sc.a), tc.rgb, tc.a);
}
`;

export const LIVERIES = {
  /** Black body, white doors and roof, gold badge, POLICÍA PATRULLA on the rear doors, 07 on the roof and the boot lid. */
  blackwhite: {
    /** The body paint with the scheme in it: `base` is the plain paint, `off` where this mesh's own origin lies in the car (the swinging door's hinge). */
    paint(base, off = [0, 0, 0]) {
      const key = off.join(',') + '|' + base.uuid;
      if (!made.has(key)) {
        const m = base.clone(), t = textures(), u = { uLvL: { value: t.left }, uLvR: { value: t.right }, uLvT: { value: t.top }, uOff: { value: new THREE.Vector3(...off) } };
        m.onBeforeCompile = (sh) => {
          Object.assign(sh.uniforms, u);
          sh.vertexShader = 'uniform vec3 uOff; varying vec3 vLvP; varying vec3 vLvN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLvP = position + uOff; vLvN = normal;');
          sh.fragmentShader = 'uniform sampler2D uLvL; uniform sampler2D uLvR; uniform sampler2D uLvT; varying vec3 vLvP; varying vec3 vLvN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${GLSL}`);
        };
        m.customProgramCacheKey = () => 'livery-blackwhite';
        made.set(key, m);
      }
      return made.get(key);
    },
    /** The far model's colour at a point (position, normal) of the body paint: white where the scheme is, else null. */
    far(x, y, z, nx, ny) {
      if (Math.abs(nx) > 0.5 && Math.abs(x) > 0.6 && z > DOORS.z0 && z < DOORS.z1 && y > DOORS.y0 && y < DOORS.y1) return WHITE;
      if (ny > 0.6 && y > 1.25 && Math.abs(x) < ROOF.x && z > ROOF.z0 && z < ROOF.z1) return WHITE;
      return null;
    },
  },
};
