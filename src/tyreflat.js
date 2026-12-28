// A burst tyre goes flat at the BOTTOM only: the top of the tyre keeps its round shape and the part that rests on the road is pressed against it, the
// sidewalls bulging out and the contact patch spreading, while the rim sits lower in it. It is done in the vertex shader of the tyre's own material, in
// the frame of the car (not of the spinning wheel), so the flat spot stays under the wheel while it turns.
//   uTyreK     0 (inflated) .. 1 (flat)
//   uTyreSpin  how far the wheel has turned (rad), to find which part of the tyre is at the bottom
//   uTyreFlip  +1, or -1 for a wheel that is stored turned round (the cars' left wheels)
//   uTyreR     the tyre's outer radius (m)
//   uTyreRag   0 (whole) .. 1 (torn to shreds: strips of rubber on a bare rim), for a tyre that has been driven flat or shot to pieces
// `SINK` is how far a flat tyre lets the hub down, as a fraction of its radius: car.js lowers the hub and the corner of the body by the same amount.
import * as THREE from 'three';

export const SINK = 0.26;
/** ...and how much further when the rubber is gone and the rim itself is on the road. */
export const RIM_SINK = 0.1;
/** How far the hub of a tyre is let down (m): `flat` 0..1, `rag` 0..1. */
export const letDown = (R, flat, rag = 0) => R * (SINK * flat + RIM_SINK * rag * flat);

const U = new WeakMap(); // material -> its uniforms (shared with a burnt copy of it, see wreck.js)

const HEAD = /* glsl */ `
uniform float uTyreK; uniform float uTyreSpin; uniform float uTyreFlip; uniform float uTyreR; uniform float uTyreRag;
float tyreHash(float a) { return fract(sin(a * 127.1) * 43758.5453); }
`;
const BODY = /* glsl */ `
if (uTyreK > 0.0005) {
  float tf = uTyreFlip;
  vec3 pf = vec3(transformed.x * tf, transformed.y, transformed.z * tf);        // the wheel as it is stored -> the wheel as it spins
  float cs = cos(uTyreSpin), sn = sin(uTyreSpin);
  vec3 pu = vec3(pf.x, cs * pf.y - sn * pf.z, sn * pf.y + cs * pf.z);          // ... -> the car's frame, where down is down
  float R = uTyreR, yc = -R * (1.0 - (${SINK.toFixed(2)} + ${RIM_SINK.toFixed(2)} * uTyreRag) * uTyreK);   // the road, seen from the hub
  float rr = length(pf.yz);
  if (uTyreRag > 0.001 && rr > 0.66 * R) { // the tread torn off it in lengths: some to the rim, some hanging on in rags. (By where on the tyre it is, so the rags go round with the wheel)
    float th = atan(pf.z, pf.y) * 2.0691, i0 = floor(th), f0 = th - i0, h0 = tyreHash(mod(i0 + 13.0, 13.0)), h1 = tyreHash(mod(i0 + 14.0, 13.0));
    float left = mix(h0, h1, smoothstep(0.42, 0.58, f0)), gone = smoothstep(left - 0.12, left + 0.12, uTyreRag * 1.12) * (0.75 + 0.25 * tyreHash(floor(th * 7.0)));
    pf.yz *= mix(1.0, (0.66 * R + (rr - 0.66 * R) * 0.12) / rr, gone); pf.x *= 1.0 - 0.3 * gone;
    pu = vec3(pf.x, cs * pf.y - sn * pf.z, sn * pf.y + cs * pf.z);
  }
  float low = clamp((yc + 0.55 * R - pu.y) / (0.55 * R), 0.0, 1.0);
  low = low * low * (3.0 - 2.0 * low);                                           // 0 up in the tyre .. 1 at the road
  pu.x *= 1.0 + 0.5 * uTyreK * low;                                              // the sidewalls bulge
  pu.z *= 1.0 + 0.14 * uTyreK * low;                                             // the contact patch spreads
  pu.y = max(pu.y, yc);                                                          // and the bottom is pressed flat
  pf = vec3(pu.x, cs * pu.y + sn * pu.z, -sn * pu.y + cs * pu.z);
  transformed = vec3(pf.x * tf, pf.y, pf.z * tf);
}
`;

function inject(src) {
  const body = `\n${BODY}`;
  const head = HEAD + src;
  if (src.includes('#include <begin_vertex>')) return HEAD + src.replace('#include <begin_vertex>', `#include <begin_vertex>${body}`);
  return head.replace('vec3 transformed = vec3( position );', `vec3 transformed = vec3( position );${body}`); // (a material that already expanded it: wreck.js)
}

/** Add the flat-bottom deformation to material `m`, driven by `u`. Keeps whatever onBeforeCompile and program key it already had. */
function patch(m, u) {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (shader, renderer) => {
    before?.call(m, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = inject(shader.vertexShader);
  };
  m.customProgramCacheKey = () => `${key ? key.call(m) : ''}tyre`;
  m.needsUpdate = true;
}

/** Give a tyre material (one per wheel: clone it first) the deformation. Returns its uniforms. */
export function makeFlattenable(m, flip, radius) {
  const u = { uTyreK: { value: 0 }, uTyreSpin: { value: 0 }, uTyreFlip: { value: flip }, uTyreR: { value: radius }, uTyreRag: { value: 0 } };
  U.set(m, u); patch(m, u);
  return u;
}

/** A material made from a flattenable one (a burnt copy) goes on following the same wheel. */
export function inheritFlat(src, dst) {
  const u = U.get(src);
  if (u) { U.set(dst, u); patch(dst, u); }
  return u;
}

/** Find the tyre among the meshes of a wheel (the widest one across), and which way round the wheel is stored: { mesh, radius, flip }. */
export function findTyre(wheel) {
  let best = null;
  wheel.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    o.geometry.computeBoundingBox();
    const r = o.geometry.boundingBox.max.y;
    if (!best || r > best.radius + 1e-4) best = { mesh: o, radius: r };
  });
  if (!best) return null;
  const rel = new THREE.Matrix4();
  for (let o = best.mesh; o && o !== wheel; o = o.parent) { o.updateMatrix(); rel.premultiply(o.matrix); }
  best.flip = new THREE.Vector3(0, 0, 1).transformDirection(rel).z < 0 ? -1 : 1;
  return best;
}
