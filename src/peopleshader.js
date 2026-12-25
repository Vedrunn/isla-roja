// One material for every person. It is MeshStandardMaterial with a patch that reads the extra vertex data person.js writes:
//   color  = base colour (with baked occlusion), color2 = second colour (stripes, camouflage, …)
//   surf   = (roughness, bump strength, metalness, kind: 0 cloth, 1 skin, 2 shirt, 3 trousers, 4 skirt)      pat = (pattern id, size in metres, duty, strength)
//   clip   = > 0 where the shader trims a garment exactly at its hem or neckline
// Patterns are worked out per pixel from the rest-pose position, so cloth, hair and skin keep fine detail at any distance.
import * as THREE from 'three';

// Calvin's clothes were crumpled by Blender's cloth solver (tools/people/hero_cloth.py): the broad folds are in his model, and what is finer than its triangles,
// with the seams and their stitching, is in this map: the normal in the surface's own frame (R, G) and how deep in a fold it lies (B: 0.75 = not at all).
// Patterns 18 (shirt) and 19 (trousers) read it, at the place pat.yz gives.
const FOLDS = new URL('../assets/people/calvin_cloth.webp', import.meta.url).href;
let folds = null;
function foldMap() {
  if (folds) return folds;
  const flat = new THREE.DataTexture(new Uint8Array([128, 128, 191, 255]), 1, 1); flat.needsUpdate = true;   // (smooth cloth until the picture is here, or if it never comes)
  folds = { value: flat };
  new THREE.TextureLoader().load(FOLDS, (t) => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; folds.value = t; }, undefined, () => console.warn('the folds of the clothes are missing', FOLDS));
  return folds;
}

const VERT_DECL = `
attribute vec3 color2; attribute vec4 surf; attribute vec4 pat; attribute float clip;
varying vec3 vC2; varying vec4 vSurf; varying vec4 vPat; varying float vClip; varying vec3 vBind;
uniform vec4 uSway; uniform float uFirst;`;

// hair and skirts trail the body (anim.js springs uSway per person): long hair from the crown down (the face and a beard stay put),
// a skirt (surf.w = 4) from the hips to the hem
const SWAY = `
  {
    float swayK = 0.0;
    if (int(pat.x + 0.5) == 13) swayK = smoothstep(1.64, 1.3, position.y) * (1.0 - smoothstep(0.02, 0.07, position.z));
    else if (surf.w > 3.5) swayK = smoothstep(0.95, 0.5, position.y);
    transformed += uSway.xyz * swayK;
  }`;

const FRAG_DECL = `
varying vec3 vC2; varying vec4 vSurf; varying vec4 vPat; varying float vClip; varying vec3 vBind; uniform float uFirst; uniform sampler2D uFolds;
float hash31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return vnoise(p) * 0.55 + vnoise(p * 2.1 + 3.7) * 0.3 + vnoise(p * 4.3 + 9.1) * 0.15; }
// filtered square wave: 1 inside the stripe, 0 outside, fading to its average when the stripes are finer than a pixel
float stripe(float x, float period, float duty) {
  float t = x / period, w = max(fwidth(t), 1e-4), f = fract(t);
  float s = smoothstep(0.0, w, f) * (1.0 - smoothstep(duty, duty + w, f));
  return mix(s, duty, clamp(w * 1.6 - 0.3, 0.0, 1.0));
}
float band(float x, float c, float w) { return 1.0 - smoothstep(0.0, w, abs(x - c)); }
void cloth(int id, vec3 p, float a, float b, out float mask, out float h) {
  mask = 0.0; h = 0.0;
  float u = atan(p.x, p.z + 0.012) * 0.13;
  if (id == 1) { mask = stripe(u, a, b); h = mask * 0.0003; }                                    // vertical stripes
  else if (id == 2) { mask = stripe(p.y, a, b); h = mask * 0.0003; }                              // horizontal stripes
  else if (id == 3) { float s1 = stripe(u, a, b), s2 = stripe(p.y, a, b); mask = max(s1, s2) * 0.8 + s1 * s2 * 0.2; h = mask * 0.0004; } // plaid
  else if (id == 4) { mask = stripe(u, a, b); }                                                    // pinstripe
  else if (id == 5) { vec2 g = vec2(u, p.y) / a; vec2 c = fract(g) - 0.5; float d = length(c); float w = fwidth(d) + 1e-4; mask = 1.0 - smoothstep(b - w, b + w, d); } // dots
  else if (id == 6) { float n = fbm(p * (1.0 / a)); float m = smoothstep(0.52, 0.56, n); float m2 = smoothstep(0.6, 0.64, fbm(p * (1.0 / a) + 5.0)); mask = max(m * 0.7, m2); h = m * 0.0004; } // tropical blobs
  else if (id == 7) { mask = smoothstep(0.5, 0.52, fbm(p * (1.0 / a))) * 0.8 + smoothstep(0.58, 0.6, fbm(p * (1.0 / a) + 7.3)) * 0.5; }  // camouflage
  else if (id == 8) { float d = (p.x + p.y) / 0.0035; mask = 0.0; h = (sin(d * 6.2832) * 0.5 + 0.5) * 0.00035 + vnoise(p * 900.0) * 0.00015; } // denim twill
  else if (id == 9) { float r = stripe(p.x * 1.0 + p.z * 0.6, 0.006, 0.5); h = r * 0.0007; }          // ribbed knit
  else if (id == 10) { h = vnoise(p * (1.0 / max(a, 0.002))) * 0.0006 + vnoise(p * 600.0) * 0.0002; } // leather grain
  else if (id == 11) { float n = vnoise(p * 380.0); mask = smoothstep(0.45, 0.7, n) * 0.55; h = n * 0.0003; } // tweed flecks
  else if (id == 12) { // guayabera: two pairs of raised pleats down the front, a little way either side of the buttons
    float ax = abs(p.x), front = smoothstep(0.0, 0.03, p.z), chest = smoothstep(0.9, 1.0, p.y) * (1.0 - smoothstep(1.34, 1.4, p.y));
    float l = (band(ax, 0.052, 0.0026) + band(ax, 0.062, 0.0026) + band(ax, 0.094, 0.0026) + band(ax, 0.104, 0.0026)) * front * chest;
    mask = l * 0.5; h = l * 0.0009 + vnoise(p * 700.0) * 0.0001;
  }
  else if (id == 13) { float s = vnoise(vec3(p.x * 420.0, p.y * 70.0, p.z * 420.0)); mask = 0.0; h = s * 0.0006; } // hair strands
  else if (id == 14) { float w = sin(p.x * 900.0) * sin(p.z * 900.0) + sin(p.y * 900.0) * sin(p.x * 700.0); mask = clamp(w * 0.25 + 0.25, 0.0, 1.0) * 0.5; h = w * 0.0003; } // straw weave
  else if (id == 15) { h = vnoise(p * 1400.0) * 0.00008 + vnoise(p * 330.0) * 0.00012; }          // pores
  else if (id == 16) { h = vnoise(p * 2500.0) * 0.0002; }                                          // felt
  else if (id == 17) { h = (sin(p.y * 2600.0) * sin(p.x * 2600.0 + p.z * 2600.0)) * 0.00012 + vnoise(p * 1200.0) * 0.00012; } // plain weave
  else if (id == 18) { h = sin(a * 5400.0) * sin(b * 5400.0) * 0.00005 + vnoise(p * 1100.0) * 0.00012; }        // plain weave and twill along the cloth itself (a, b: its layout)
  else if (id == 19) { h = (sin((a + b) * 3000.0) * 0.5 + 0.5) * 0.00022 + vnoise(p * 900.0) * 0.00012; }
  // weaves and grains finer than a few pixels would only shimmer: fade their relief out with distance
  if (id == 8 || id == 11 || id >= 14) h *= 1.0 - smoothstep(0.0005, 0.0014, length(fwidth(p)));
}
// What the light does in them, set per pixel below: how much of it is skin, how thin the flesh is there (ears, nose, fingers), how downy the cloth is
float gSkin = 0.0, gThin = 0.0, gFuzz = 0.0;
/** The folds a garment falls into: long soft creases, more of them where a joint bends the cloth (waist, knees, elbows); a skirt hangs in pleats.
 *  Returns the height in metres; the deepest are about 3 mm. */
float drape(float kind, vec3 p) {
  if (kind > 3.5) { float a = atan(p.x, p.z), n = vnoise(vec3(a * 1.7, p.y * 1.3, 3.0)); return (sin(a * 11.0 + n * 5.0) * 0.5 + 0.5) * 0.0034 * smoothstep(1.0, 0.72, p.y) + vnoise(p * vec3(26.0, 9.0, 26.0)) * 0.0012; }
  float limbs = smoothstep(0.17, 0.26, abs(p.x)) * step(0.9, p.y);                                  // the sleeves
  float bend = max(max(band(p.y, 1.02, 0.12), band(p.y, 0.5, 0.13) * step(p.y, 0.8)), max(limbs * 0.7, band(p.y, 0.86, 0.09) * 0.8));
  // (round the waist and the joints they run across, hanging cloth falls down: neither in straight lines, so the noise itself is pushed about first)
  vec3 q = p * mix(vec3(17.0, 9.0, 17.0), vec3(7.0, 16.0, 7.0), bend) + (vnoise(p * 9.0) - 0.5) * 3.2;
  float a = 1.0 - abs(vnoise(q) * 2.0 - 1.0), b = 1.0 - abs(vnoise(q * 2.2 + 11.0) * 2.0 - 1.0);
  return (a * a * a * 0.0026 + b * b * 0.0004) * (0.25 + 0.75 * bend);
}
float line(float d, float w, float px) { return 1.0 - smoothstep(w, w + max(px, 0.0004), d); }
// Tailoring drawn per pixel from the rest-pose position: button placket, buttons and collar on shirts (w = 2), fly, pockets and creases on trousers (w = 3)
void tailoring(float sw, vec3 p, float inside, inout vec3 col, inout float h) {
  float ax = abs(p.x);
  float px = max(fwidth(p.x) + fwidth(p.y), 0.0006) * 0.5;
  if (sw < 2.5) {
    float front = smoothstep(0.02, 0.05, p.z), run = smoothstep(0.93, 0.95, p.y) * (1.0 - smoothstep(1.41, 1.43, p.y));
    float l = line(abs(ax - 0.0135), 0.0003, px) * front * run;
    col *= 1.0 - 0.3 * l; h -= l * 0.0005;
    h += (1.0 - smoothstep(0.0125, 0.0145, ax)) * front * run * 0.0005;
    float k = clamp(floor((1.375 - p.y) / 0.085 + 0.5), 0.0, 5.0), yc = 1.375 - k * 0.085;
    float d = length(vec2(p.x, p.y - yc)), btn = (1.0 - smoothstep(0.0046, 0.0046 + px, d)) * front * step(0.935, p.y) * step(p.y, 1.4);
    float hole = (1.0 - smoothstep(0.0008, 0.0008 + px, length(vec2(abs(p.x) - 0.0013, abs(p.y - yc) - 0.0013)))) * btn;
    col = mix(col, col * 0.62 + 0.07, btn); col *= 1.0 - 0.5 * hole; h += btn * 0.0013 - hole * 0.0006;
    float neckZone = smoothstep(1.3, 1.33, p.y) * (1.0 - smoothstep(0.11, 0.135, ax));
    float cb = (1.0 - smoothstep(0.026, 0.03, inside)) * step(0.0, inside) * neckZone;
    float edge = line(abs(inside - 0.0285), 0.0005, px) * neckZone * step(0.0, inside);
    col *= 1.0 + 0.05 * cb; col *= 1.0 - 0.28 * edge; h += cb * 0.0009 - edge * 0.0005;
  } else {
    float front = smoothstep(0.015, 0.045, p.z), back = smoothstep(-0.03, -0.06, p.z);
    float xl = 0.018 * smoothstep(0.885, 0.835, p.y);
    float fly = line(abs(p.x - xl), 0.0005, px) * front * step(0.83, p.y) * step(p.y, 0.972);
    float fb = (1.0 - smoothstep(0.004, 0.004 + px, length(vec2(p.x, p.y - 0.958)))) * front;
    vec2 A = vec2(0.078, 0.968), Bp = vec2(0.122, 0.868), q = vec2(ax, p.y), AB = Bp - A;
    float t = clamp(dot(q - A, AB) / dot(AB, AB), 0.0, 1.0);
    float pk = line(length(q - A - t * AB), 0.0006, px) * front * step(0.05, ax);
    float rd = max(abs(ax - 0.078) - 0.055, abs(p.y - 0.9) - 0.047);
    float bp = (line(abs(rd), 0.0005, px) + 0.7 * line(abs(rd + 0.005), 0.0004, px) * step(0.89, p.y)) * back;
    float crease = line(abs(ax - 0.108), 0.0012, px) * smoothstep(0.1, 0.16, p.y) * (1.0 - smoothstep(0.78, 0.84, p.y)) * front;
    col *= 1.0 - 0.26 * fly - 0.3 * pk - 0.28 * bp - 0.07 * crease; col = mix(col, col * 0.65 + 0.06, fb);
    h += -fly * 0.0005 - pk * 0.0007 - bp * 0.0004 + fb * 0.001 - crease * 0.0002;
  }
}`;

let material = null;
/**
 * The people material. `own`: a material of one's own (same shader program) for an animated person, whose hair and skirt sway by its
 * userData.sway uniform; userData.first is 1 while the player looks out of this person's own eyes at the wheel. Without it, the one shared material (frozen and far copies, drivers: no sway).
 */
export function peopleMaterial(own = false) {
  if (material && !own) return material;
  const sway = { value: new THREE.Vector4() }, first = { value: 0 };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  m.userData.sway = own ? sway : null; m.userData.first = own ? first : null;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSway = sway; shader.uniforms.uFirst = first; shader.uniforms.uFolds = foldMap();
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>' + VERT_DECL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vC2 = color2; vSurf = surf; vPat = pat; vClip = clip; vBind = position;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>' + SWAY)
      // first person: his arms start nearer to the eye than the camera's near plane, which would cut them open: what is nearer is squeezed, in order, into the first sliver of depth behind the plane
      .replace('#include <project_vertex>', '#include <project_vertex>\n if (uFirst > 0.5 && gl_Position.w > 0.01) gl_Position.z = max(gl_Position.z, gl_Position.w * (-1.0 + 0.008 * min(gl_Position.w, 0.25)));');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>' + FRAG_DECL)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (vClip > 0.0) discard;\n if (uFirst > 0.5 && vBind.y > 1.4 && abs(vBind.x) < 0.14) discard;')   // (first person: the eye is inside his head)
      // colour: primary, mixed with the second by the pattern; a hem line and seam darken what is near a trimmed edge
      .replace('#include <color_fragment>', `
        float pMask = 0.0, pH = 0.0; int pid = int(vPat.x + 0.5);
        cloth(pid, vBind, max(vPat.y, 0.0005), vPat.z, pMask, pH);
        bool folded = pid == 18 || pid == 19; vec2 fdx = dFdx(vPat.yz), fdy = dFdy(vPat.yz); vec3 fold = vec3(0.5, 0.5, 0.75);
        if (folded) fold = textureGrad(uFolds, vPat.yz, fdx, fdy).xyz;
        if (uFirst > 0.5 && pid == 15) { // the skin of his hands, seen from his own eyes: fine lines instead of coarse pores
          float l1 = abs(vnoise(vBind * vec3(900.0, 620.0, 900.0)) - 0.5), l2 = abs(vnoise(vBind * 420.0 + 5.0) - 0.5);
          pH = (smoothstep(0.0, 0.25, l1) * 0.6 + smoothstep(0.0, 0.2, l2)) * 0.000011;
        }
        vec3 baseCol = mix(vColor.rgb, vC2, clamp(pMask * (pid >= 12 ? 1.0 : vPat.w), 0.0, 1.0));
        float inside = -vClip;
        float seam = (1.0 - smoothstep(0.0012, 0.0026, abs(inside - 0.011))) * step(0.0, inside) * step(inside, 0.03);
        baseCol *= (0.78 + 0.22 * smoothstep(0.0, 0.006, inside)) * (1.0 - 0.16 * seam);
        if (vSurf.w > 1.5 && vSurf.w < 3.5) tailoring(vSurf.w, vBind, inside, baseCol, pH);
        if (uFirst > 0.5 && pid == 15) {
          float blood = fbm(vBind * 70.0), v = abs(fbm(vBind * vec3(34.0, 15.0, 34.0) + 2.0) - 0.5), vein = (1.0 - smoothstep(0.0, 0.035, v)) * smoothstep(0.98, 0.9, vBind.y);
          baseCol *= mix(vec3(1.0, 1.08, 1.12), vec3(0.96, 0.93, 0.94), blood) * mix(vec3(1.0), vec3(0.86, 0.94, 0.97), vein * 0.7);
        }
        // up close: the drape of the cloth, its uneven dye and wear; the blood under the skin. Further off none of it could be seen, and none of it is worked out.
        float nearK = 1.0 - smoothstep(13.0, 20.0, length(vViewPosition)), drapeH = 0.0, oily = 0.0;
        bool isSkin = vSurf.w > 0.5 && vSurf.w < 1.5, isCloth = !isSkin && !folded && pid != 13 && pid != 10 && vSurf.z < 0.2 && vBind.y > 0.1 && vBind.y < 1.5;
        gSkin = isSkin && vSurf.z < 0.2 ? 1.0 : 0.0; gFuzz = isSkin ? 0.35 : folded ? 0.7 : isCloth ? 1.0 : 0.15;
        if (nearK > 0.0 && uFirst < 0.5) {
          if (isCloth) {
            drapeH = drape(vSurf.w, vBind) * nearK;
            float dye = fbm(vBind * 7.0) - 0.5, wear = vnoise(vBind * 46.0) - 0.5;
            baseCol *= 1.0 + nearK * (dye * 0.16 + wear * 0.06 - 0.06 + drapeH * 40.0);                // (the hollows between the folds take less light)
          } else if (isSkin) {
            bool head = vBind.y > 1.46 && abs(vBind.x) < 0.13;
            float ax = abs(vBind.x), blotch = fbm(vBind * 34.0) - 0.5, spot = vnoise(vBind * 260.0);
            float flush = head ? exp(-(pow(ax - 0.042, 2.0) + pow(vBind.y - 1.622, 2.0)) * 1500.0) * smoothstep(0.03, 0.08, vBind.z)
              + exp(-(ax * ax + pow(vBind.y - 1.625, 2.0)) * 4500.0) * smoothstep(0.085, 0.105, vBind.z) : 0.0;
            if (head) {
              gThin = max(smoothstep(0.068, 0.082, ax) * band(vBind.y, 1.645, 0.05), smoothstep(0.1, 0.112, vBind.z) * 0.4);
              oily = smoothstep(0.05, 0.0, ax) * smoothstep(0.06, 0.09, vBind.z);                         // (the brow, the nose and the chin shine a little)
              baseCol *= 1.0 - 0.13 * nearK * exp(-(pow(ax - 0.033, 2.0) * 1600.0 + pow(vBind.y - 1.648, 2.0) * 9000.0)) * smoothstep(0.05, 0.08, vBind.z);   // (under the eyes)
            }
            baseCol *= mix(vec3(1.0), vec3(1.07, 0.93, 0.92), nearK * clamp(flush * 1.2 + blotch * 0.6, -0.4, 1.0));
            baseCol *= 1.0 - nearK * 0.10 * smoothstep(0.72, 0.92, spot);
          }
        }
        baseCol *= folded ? 1.0 + (fold.z - 0.75) * (fold.z < 0.75 ? 1.15 : 0.9) : 1.0;   // (dark in the folds and the seams, worn paler on the creases)
        if (!gl_FrontFacing) baseCol *= 0.55;
        diffuseColor.rgb *= baseCol;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vSurf.x;
        if (gSkin > 0.5) roughnessFactor = clamp(mix(0.56, 0.40, oily) + (vnoise(vBind * 90.0) - 0.5) * 0.14 * nearK, 0.3, 0.8);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.z;')
      // small bumps from the pattern's height, by screen-space derivatives
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float hh = pH * vSurf.y * 3.0 + drapeH * 1.2;
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          if (folded) {   // the map's normal, in the frame of the cloth's layout (as three.js does for a normal map without tangents)
            vec3 q1 = cross(dpy, normal), q0 = cross(normal, dpx), T = q1 * fdx.x + q0 * fdy.x, Bt = q1 * fdx.y + q0 * fdy.y;
            float dd = max(dot(T, T), dot(Bt, Bt)), k = dd == 0.0 ? 0.0 : inversesqrt(dd);
            vec3 fn = vec3(fold.xy * 2.0 - 1.0, 0.0); fn.z = sqrt(max(0.05, 1.0 - dot(fn.xy, fn.xy)));
            normal = normalize((T * fn.x + Bt * fn.y) * k * faceDirection + normal * fn.z);
          }
          float dhx = dFdx(hh), dhy = dFdy(hh);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
          vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
          normal = normalize(abs(det) * normal - grad);
        }`)
      // Light that goes into skin comes out again a little way off, the red of it furthest: it reaches round past where the surface turns from the light, in
      // red, and through what is thin (an ear, a nostril) with the sun behind it. And the down on cloth and skin catches light along the edge of a figure. Both are worked out
      // from each light as it falls there (its shadow included), so nothing glows in the dark. (three.js's own light, then what these add to it.)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        void RE_Direct_People( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
          RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
          float nl = dot( geometryNormal, directLight.direction ), nv = saturate( dot( geometryNormal, geometryViewDir ) );
          vec3 lit = directLight.color * BRDF_Lambert( material.diffuseColor );
          if ( gSkin > 0.5 ) {
            vec3 w = vec3( 0.40, 0.15, 0.08 );
            reflectedLight.directDiffuse += ( max( vec3( 0.0 ), nl + w ) / ( ( 1.0 + w ) * ( 1.0 + w ) ) - max( nl, 0.0 ) ) * lit;
            if ( gThin > 0.0 ) reflectedLight.directDiffuse += gThin * pow( saturate( dot( geometryViewDir, - normalize( directLight.direction + geometryNormal * 0.35 ) ) ), 3.0 ) * vec3( 1.0, 0.22, 0.10 ) * lit * 1.6;
          }
          float edge = 1.0 - nv; edge *= edge; edge *= edge;
          reflectedLight.directDiffuse += gFuzz * edge * saturate( nl * 0.6 + 0.4 ) * lit * 0.8;
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_People`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { // the same down under the open sky: a soft pale line round the figure, which lifts it off the street behind it
          float edge = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 3.0 );
          reflectedLight.indirectDiffuse += gFuzz * edge * 0.55 * ( irradiance + iblIrradiance ) * BRDF_Lambert( mix( material.diffuseColor, vec3( 0.5 ), 0.25 ) );
        }`);
  };
  m.customProgramCacheKey = () => 'people-v8';
  if (!own) material = m;
  return m;
}
