// The air between the eye and everything else: what every material with fog, and the sky itself, look through.
// - Clearing away: what is behind the air loses contrast and colour with distance. Two things in it: the haze (salt, dust, exhaust and damp), thickest at sea
//   level and thinner with height, integrated along each view ray; and the clear air, the same everywhere, which takes the blue first. So sunlit things
//   far off go a little warmer and shaded ones bluer, as they do outdoors, instead of everything going one flat colour.
// - The light in it: airColor() is the colour of a great depth of air in a given direction: the horizon's colour, that of the sky higher up, and brighter and
//   warmer towards the sun. sky.js looks through the very same function, so what is far enough away melts into exactly the sky that is behind it.
// - The render distance: nothing is drawn past fog.far (streaming.js), so the last stretch closes up entirely. It goes by the distance from the eye,
//   not by the depth into the picture, so that it does not move when the camera only turns.
// It lives in three.js's own fog chunks: no pass, no texture, the same at every graphics level. The clock (daynight.js) gives the colours, the
// weather (atmosphere.js) how thick it is; the sunbeams and the lamps' glow in it are volumetric.js.
import * as THREE from 'three';

/** x: haze per metre at sea level, y: how fast it thins with height (per metre), z: sea level (islandData.js SEA), w: clear air per metre. */
export const HAZE = { x: 0.0014, y: 1 / 60, z: -0.6, w: 0.00025 };
// (plain objects, not THREE.Vector4 and Color: those are cloned with the uniforms, these are shared by every material, which sees them change)
const SUN = { x: 0, y: 1, z: 0, w: 0 };      // towards the light in the air (the sun, the moon at night); w: the drift of the haze, a time
const UP = { r: 0, g: 0, b: 0 }, GLOW = { r: 0, g: 0, b: 0 };
export const AIR_UNIFORMS = { hazeP: { value: HAZE }, airSun: { value: SUN }, airUp: { value: UP }, airGlow: { value: GLOW } };

/** The colour of the air looking along `dir`; `base`: the horizon's (the fog's colour). */
export const AIR_GLSL = /* glsl */`
	uniform vec4 hazeP, airSun; uniform vec3 airUp, airGlow;
	vec3 airColor( vec3 base, vec3 dir ) {
		float up = max( dir.y, 0.0 ), s = max( dot( dir, airSun.xyz ), 0.0 ), s2 = s * s, s8 = s2 * s2 * s2 * s2;
		return mix( base, airUp, up / ( up + 0.3 ) ) + airGlow * ( 0.25 * s2 + 0.75 * s8 );
	}`;

// (A MeshStandardMaterial's pixels know where they are already, from vViewPosition: the place is worked out from that there, not carried from every corner of
// every triangle: numbers saved for each of the millions the city has.)
const AIR_FRAGMENT = /* glsl */`
	vec3 airV = vFogWorld - cameraPosition; float airD = max( length( airV ), 0.001 ); vec3 airDir = airV / airD;
	// the haze, exponential in height above the sea, integrated along the ray from the eye
	float hk = max( hazeP.y, 1e-4 ), h0 = max( cameraPosition.y - hazeP.z, 0.0 ), h1 = max( vFogWorld.y - hazeP.z, 0.0 ), hd = h1 - h0;
	float hInt = abs( hd ) > 0.01 ? ( exp( - hk * h0 ) - exp( - hk * h1 ) ) / ( hk * hd ) : exp( - hk * h0 );
	// never quite even: slow banks a hundred metres or two across, drifting with the wind
	vec2 airQ = cameraPosition.xz + airV.xz * min( 0.7, 110.0 / airD );
	float bank = 1.0 + 0.32 * sin( airQ.x * 0.019 + airSun.w + 1.7 * sin( airQ.y * 0.011 ) ) * sin( airQ.y * 0.023 - airSun.w * 0.8 );
	vec3 through = exp( - hazeP.x * airD * hInt * bank * vec3( 0.9, 1.0, 1.12 ) - hazeP.w * airD * vec3( 0.45, 0.85, 1.7 ) );
	through *= 1.0 - smoothstep( fogNear, fogFar, airD );
	gl_FragColor.rgb = mix( airColor( fogColor, airDir ), gl_FragColor.rgb, through );`;

let installed = false;
/** Puts the air into three.js's fog chunks and gives every built-in material its uniforms. Must run before the first shader is compiled. */
export function installHaze() {
  if (installed) return true;
  const C = THREE.ShaderChunk, edits = [
    ['fog_pars_vertex', 'varying float vFogDepth;', '#ifndef STANDARD\n\tvarying vec3 vFogWorld;\n\t#endif'],
    // the world position from the view-space one (rigid view matrix: rotate back by its transpose)
    ['fog_vertex', 'vFogDepth = - mvPosition.z;', '#ifndef STANDARD\n\tvFogWorld = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );\n\t#endif'],
    ['fog_pars_fragment', 'varying float vFogDepth;', `#ifndef STANDARD\n\tvarying vec3 vFogWorld;\n\t#endif${AIR_GLSL}`],
  ];
  if (!C.fog_fragment.includes('fogFactor') || !edits.every(([k, a]) => C[k].includes(a))) { console.warn('haze: the fog chunks are not the expected ones, no haze'); return false; }
  for (const [k, a, b] of edits) C[k] = C[k].replace(a, b);
  C.fog_fragment = `#ifdef USE_FOG\n\t#ifdef STANDARD\n\tvec3 vFogWorld = - transpose( mat3( viewMatrix ) ) * ( vViewPosition + viewMatrix[ 3 ].xyz );\n\t#endif${AIR_FRAGMENT}\n#endif`;
  for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u && u.fogColor) Object.assign(u, AIR_UNIFORMS); }
  return (installed = true);
}

const mix = (a, b, k) => a + (b - a) * k;
/** The light in the air for this moment. fog, top: the horizon's and the overhead sky's colours, glow: the light round the sun, `clear`: 0..1, how much of it the clouds let through. */
export function lightAir(fog, top, glow, sun, moon, elevation, clear = 1) {
  for (const k of ['r', 'g', 'b']) { UP[k] = mix(fog[k], top[k], 0.4); GLOW[k] = glow[k] * clear; }
  const v = elevation > -10 ? sun : moon; SUN.x = v.x; SUN.y = v.y; SUN.z = v.z;   // (the glow is out where they change over)
}
/** How much air there is: haze per metre, the height it thins over (m); `drift`: a time, moves the banks. */
export function thicken(perMetre, height, drift) { HAZE.x = perMetre; HAZE.y = 1 / height; SUN.w = drift; }
/** How much haze is overhead at this height: what the sky is seen through (sky.js divides it by the slope of the ray). */
export const hazeOver = (y) => (HAZE.x / HAZE.y) * Math.exp(-HAZE.y * Math.max(y - HAZE.z, 0));
