// The main character's own material (Calvin). He is drawn close up all the time, so what the people material works out per pixel from noise (peopleshader.js:
// everybody else still uses it) is painted for him instead: tools/people/detail lays his skin, clothes and gear out flat and paints them, and this reads the paint.
// One mesh, one material, one draw call. The maps are two texture arrays of three layers (0 his clothes, 1 his head, 2 neck, arms, hair, boots, belt, watch):
//   uCol  colour, and in its alpha the roughness (for hair: how solid it is)          uNrm  the normal, in the frame of the layout
// Vertex data: color = ambient occlusion · surf = (roughness of what has no map, how thin the flesh is, metalness, _) · pat = (what it is, u, v, layer)
//   what: 18 shirt, 19 trousers, 20 skin, 21 hair, 22 leather, 23 metal, 24 eye, 25 behind glass; anything lower (the stand-in) is plain vertex colour
import * as THREE from 'three';

const DIR = new URL('../assets/people/calvin/', import.meta.url).href, LAYERS = ['cloth', 'head', 'gear'];
let maps = null;

/** The two arrays, one grey texel each until the worker has them ready. */
function heroMaps() {
  if (maps) return maps;
  const plain = (v, f) => { const t = new THREE.DataArrayTexture(new Uint8Array([...v, ...v, ...v]), 1, 1, 3); t.format = f; t.needsUpdate = true; return t; };
  maps = { col: { value: plain([150, 128, 104, 160], THREE.RGBAFormat) }, nrm: { value: plain([128, 128], THREE.RGFormat) }, ready: null };
  const gl = document.createElement('canvas').getContext('webgl2'), packed = !!(gl && gl.getExtension('WEBGL_compressed_texture_s3tc') && gl.getExtension('EXT_texture_compression_rgtc') && gl.getExtension('WEBGL_compressed_texture_s3tc_srgb'));
  const fine = packed && !!gl.getExtension('EXT_texture_compression_bptc');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  maps.ready = Promise.all(LAYERS.map((name, layer) => new Promise((done, fail) => {
    const w = new Worker(new URL('./heroskinworker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { w.terminate(); e.data.error ? fail(new Error(e.data.error)) : done(e.data); }; w.onerror = (e) => fail(new Error(e.message));
    w.postMessage({ col: `${DIR}${name}.webp`, dat: `${DIR}${name}_d.webp`, layer, packed, fine });
  }))).then((L) => {
    const make = (key, format) => {
      const n = L[0].size, mips = L[0][key].map((_, i) => { const parts = L.map((l) => l[key][i]), len = parts[0].length, data = new Uint8Array(len * 3), s = Math.max(1, n >> i); parts.forEach((p, k) => data.set(p, k * len)); return { data, width: s, height: s, depth: 3 }; });
      let t;
      if (packed) t = new THREE.CompressedArrayTexture(mips, n, n, 3, format, THREE.UnsignedByteType);
      else { t = new THREE.DataArrayTexture(mips[0].data, n, n, 3); t.format = format; t.generateMipmaps = true; }
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; if (key === 'cm') t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
    };
    maps.col.value = make('cm', packed ? (fine ? THREE.RGBA_BPTC_Format : THREE.RGBA_S3TC_DXT5_Format) : THREE.RGBAFormat); maps.nrm.value = make('nm', packed ? THREE.RED_GREEN_RGTC2_Format : THREE.RGFormat);
  }).catch((e) => console.warn('the main character’s textures are missing', e));
  return maps;
}
/** Resolves when his textures are on their way to the graphics card. */
export const heroTextures = () => heroMaps().ready;

const VERT = `
attribute vec4 surf; attribute vec4 pat;
varying vec4 vSurf; varying vec4 vPat; varying vec3 vBind; uniform float uFirst;`;
const FRAG = `
varying vec4 vSurf; varying vec4 vPat; varying vec3 vBind; uniform float uFirst; uniform highp sampler2DArray uCol; uniform highp sampler2DArray uNrm;
float gGloss = 0.0, gSkin = 0.0, gThin = 0.0, gFuzz = 0.0, gHair = 0.0, gAO = 1.0, gShift = 0.0; vec3 gSoft = vec3(0.0), gStrand = vec3(0.0);`;

let shared = null;
/** `own`: his live figure (userData.sway is there for anim.js, userData.first is 1 while the player looks out of his eyes). Without it, the one for his baked seated copies. */
export function heroMaterial(own = false) {
  if (shared && !own) return shared;
  const tex = heroMaps(), first = { value: 0 };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, alphaToCoverage: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });   // (that is: solid, in the picture's alpha too, or what lies thin behind him, the horizon, would be drawn through him)
  m.userData.sway = own ? { value: new THREE.Vector4() } : null; m.userData.first = own ? first : null;   // (his hair is short: nothing of his sways)
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFirst = first; shader.uniforms.uCol = tex.col; shader.uniforms.uNrm = tex.nrm;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>' + VERT)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vSurf = surf; vPat = pat; vBind = position;')
      // first person: his arms start nearer to the eye than the camera's near plane, which would cut them open: what is nearer is squeezed, in order, into the first sliver of depth behind the plane
      .replace('#include <project_vertex>', '#include <project_vertex>\n if (uFirst > 0.5 && gl_Position.w > 0.01) gl_Position.z = max(gl_Position.z, gl_Position.w * (-1.0 + 0.008 * min(gl_Position.w, 0.25)));');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>' + FRAG)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (uFirst > 0.5 && vBind.y > 1.4 && abs(vBind.x) < 0.14) discard;')   // (first person: the eye is inside his head)
      .replace('#include <color_fragment>', `
        int what = int(vPat.x + 0.5); bool painted = what >= 18; vec3 at = vec3(vPat.yz, floor(vPat.w + 0.5)); vec4 paint = vec4(1.0, 1.0, 1.0, vSurf.x);
        vec2 dux = dFdx(vPat.yz), duy = dFdy(vPat.yz); float weave = 0.0; vec2 thread = vec2(0.0);
        if (painted) {
          paint = texture(uCol, at); gAO = vColor.r;
          if (what == 21) { // hair: solid down to the strands' ends; smaller sizes of the map are thinned out by averaging, so they are filled up again
            float lod = max(0.0, 0.5 * log2(max(dot(dux, dux), dot(duy, duy)) * 4194304.0));
            float solid = paint.a * (1.0 + lod * 0.3); solid = (solid - 0.42) / max(fwidth(solid), 0.02) + 0.5; if (solid <= 0.02) discard;
            gHair = 1.0; paint.a = 0.36; diffuseColor.a = clamp(solid, 0.0, 1.0);   // (soft-edged, through the samples of the antialiasing)
          }
          gSkin = what == 20 ? 1.0 : 0.0; gFuzz = what == 20 ? 0.35 : what < 20 ? 0.6 : 0.0; gThin = what == 20 ? vSurf.y : 0.0;
          if (what < 20) { // the weave, along the cloth itself: plain for the shirt, a twill's diagonal for the trousers; gone before it is finer than the pixels
            vec2 q = vPat.yz * (what == 18 ? 9800.0 : 7600.0); if (what == 19) q = vec2(q.x + q.y, (q.y - q.x) * 0.22);
            float fine = 1.0 - smoothstep(0.9, 2.6, length(fwidth(q))); thread = cos(q) * fine; weave = sin(q.x) * (what == 18 ? sin(q.y) : 1.0) * fine;
            paint.rgb *= 1.0 + weave * 0.075;
          }
          diffuseColor.rgb *= paint.rgb * mix(1.0, gAO, 0.45);
        } else diffuseColor.rgb *= vColor.rgb;
        if (!gl_FrontFacing && what != 21) diffuseColor.rgb *= 0.75;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = paint.a;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.z;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (what == 21) normal *= faceDirection;   // (a lock of hair is lit by the way it lies, whichever side of the ribbon is seen)
        gSoft = normal; float facing = what == 21 ? 1.0 : faceDirection;
        if (painted) {
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), q1 = cross(dpy, normal), q0 = cross(normal, dpx), T = q1 * dux.x + q0 * duy.x, Bt = q1 * dux.y + q0 * duy.y;
          float dd = max(dot(T, T), dot(Bt, Bt)), k = dd == 0.0 ? 0.0 : inversesqrt(dd);
          vec3 fn = vec3(texture(uNrm, at).xy * 2.0 - 1.0, 0.0); fn.xy += thread * (what == 18 ? 0.16 : 0.13); if (uFirst > 0.5 && what == 20) fn.xy *= 0.4;   // (his hands from his own eyes: the grain of the skin is finer than that)
          fn.z = sqrt(max(0.05, 1.0 - dot(fn.xy, fn.xy)));
          if (what == 21) { gStrand = normalize(Bt * k + 1e-5); gShift = fn.x; gGloss = clamp(fn.y / 1.6 + 0.5, 0.0, 1.0); gGloss *= gGloss * gGloss; fn.y = 0.0; fn.z = sqrt(max(0.05, 1.0 - fn.x * fn.x)); }
          normal = normalize((T * fn.x + Bt * fn.y) * k * facing + normal * fn.z);
        }`)
      // Light in skin comes out again a little way off, the red of it furthest: red turns with the round shape beneath (gSoft) and reaches past the edge of the shadow,
      // blue with every pore. Hair catches it along the strand, twice: a pale glint, and a deeper coloured one nearer the root. The down on cloth takes it along the edge.
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        void RE_Direct_Hero( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
          float nl = dot( geometryNormal, directLight.direction ), nv = saturate( dot( geometryNormal, geometryViewDir ) );
          vec3 lit = directLight.color * BRDF_Lambert( material.diffuseColor );
          if ( gHair > 0.5 ) {
            vec3 H = normalize( directLight.direction + geometryViewDir ); float wrap = saturate( nl * 0.7 + 0.3 );
            float a = dot( normalize( gStrand + geometryNormal * ( 0.10 + gShift * 0.5 ) ), H ), b = dot( normalize( gStrand - geometryNormal * ( 0.14 - gShift * 0.5 ) ), H );
            float s1 = pow( max( 0.0, 1.0 - a * a ), 60.0 ), s2 = pow( max( 0.0, 1.0 - b * b ), 14.0 );
            reflectedLight.directDiffuse += wrap * lit * 0.85;
            reflectedLight.directSpecular += directLight.color * saturate( nl * 1.4 + 0.25 ) * gAO * ( s1 * ( 0.018 + 0.20 * gGloss ) + s2 * material.diffuseColor * 0.42 )   /* a little gel in it: it shines strand by strand, never as a band */;
            return;
          }
          RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
          if ( gSkin > 0.5 ) {
            float ns = dot( gSoft, directLight.direction ); vec3 n3 = mix( vec3( nl ), vec3( ns ), vec3( 0.25, 0.10, 0.0 ) ), w = vec3( 0.36, 0.14, 0.075 );
            reflectedLight.directDiffuse += ( max( vec3( 0.0 ), n3 + w ) / ( ( 1.0 + w ) * ( 1.0 + w ) ) - max( nl, 0.0 ) ) * lit;
            if ( gThin > 0.0 ) reflectedLight.directDiffuse += gThin * pow( saturate( dot( geometryViewDir, - normalize( directLight.direction + geometryNormal * 0.35 ) ) ), 3.0 ) * vec3( 1.0, 0.22, 0.10 ) * lit * 1.6;
          }
          float edge = 1.0 - nv; edge *= edge; edge *= edge;
          reflectedLight.directDiffuse += gFuzz * edge * saturate( nl * 0.6 + 0.4 ) * lit * 0.8;
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Hero`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { // what lies deep takes less of the sky (its reflection too), and the down on cloth and skin draws a soft pale line round him, which lifts him off the street behind
          float edge = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 3.0 );
          reflectedLight.indirectDiffuse *= mix( gAO, 1.0, 0.1 ); reflectedLight.indirectSpecular *= gHair > 0.5 ? ( 0.15 + 1.1 * gGloss ) * gAO : gAO * gAO;
          reflectedLight.indirectDiffuse += gFuzz * edge * 0.5 * gAO * ( irradiance + iblIrradiance ) * BRDF_Lambert( mix( material.diffuseColor, vec3( 0.5 ), 0.25 ) );
        }`);
  };
  m.customProgramCacheKey = () => 'calvin-v1';
  if (!own) shared = m;
  return m;
}
