// A burst tyre goes flat at the BOTTOM only: the top of the tyre keeps its round shape and the part that rests on the road is pressed against it, the
// sidewalls bulging out and the contact patch spreading, while the rim sits lower in it. It is done in the vertex shader of the tyre's own material, in
// the frame of the car (not of the spinning wheel), so the flat spot stays under the wheel while it turns.
//   uTyreK     0 (inflated) .. 1 (flat)
//   uTyreSpin  how far the wheel has turned (rad), to find which part of the tyre is at the bottom
//   uTyreFlip  +1, or -1 for a wheel that is stored turned round (the cars' left wheels)
//   uTyreR     the tyre's outer radius (m)
// `SINK` is how far a flat tyre lets the hub down, as a fraction of its radius: car.js lowers the hub and the corner of the body by the same amount.
import * as THREE from 'three';

export const SINK = 0.26;

const U = new WeakMap(); // material -> its uniforms (shared with a burnt copy of it, see wreck.js)

const HEAD = /* glsl */ `
uniform float uTyreK; uniform float uTyreSpin; uniform float uTyreFlip; uniform float uTyreR;
`;
const BODY = /* glsl */ `
if (uTyreK > 0.0005) {
  float tf = uTyreFlip;
  vec3 pf = vec3(transformed.x * tf, transformed.y, transformed.z * tf);        // the wheel as it is stored -> the wheel as it spins
  float cs = cos(uTyreSpin), sn = sin(uTyreSpin);
  vec3 pu = vec3(pf.x, cs * pf.y - sn * pf.z, sn * pf.y + cs * pf.z);          // ... -> the car's frame, where down is down
  float R = uTyreR, yc = -R * (1.0 - ${SINK.toFixed(2)} * uTyreK);              // the road, seen from the hub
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
  const u = { uTyreK: { value: 0 }, uTyreSpin: { value: 0 }, uTyreFlip: { value: flip }, uTyreR: { value: radius } };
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
