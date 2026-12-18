// The title screen's background: the key art itself (assets/menu/keyart.webp), alive.
//
// Nothing here is rebuilt: every pixel comes from the picture, moved in place and relit. Two mask images made from the picture
// (tools/menuart/build_masks.py) say which pixel is which: the sky, the man, the trees and grass, the helicopter, the smoke, the fog
// banks, the sea. One shader then, per pixel, every frame:
//
//  - moves it: the trees, the banana leaves and the grass sway in the wind (gusting); the man breathes, shifts his weight, turns his head
//    a touch, his hair and shirt stir; the helicopter hovers and its searchlight sweeps; the clouds, the fog banks and the smoke drift
//    (flow: two copies of the picture slide along the drift and cross-fade, so the motion never ends and never jumps); the sea ripples;
//    the mouse leans the near things against the far ones;
//  - lights it: the fires flicker, the city's lights twinkle, the sun glitters on the sea, the rotor turns, the helicopter's lights
//    blink, the beam is full of drifting dust, fog drifts over the city in layers lit by the beam; now and then an explosion in the city,
//    heat lightning at night;
//  - and takes the whole picture through the evening (cycle.js): the sun sinks into the sea, the sky goes purple, then night: the moon
//    and the stars come out, the city's lights and the fires burn on in the dark, the searchlight carries further; and back to the sunset.
// The picture's own painted title, searchlight and sun are taken out of it (keyart_notitle / _nobeam / _nosun.png): the shader draws
// the searchlight and the setting sun itself, and the title is live text over the picture (the .t-film block in index.html, placed
// on the picture by menu.js from layout()). Sparks over the fires and embers in the air are a few hundred points on top.
//
// The picture fills the screen (cropped a little if need be, never more than ~15%; past that it is letterboxed into black).
import * as THREE from 'three';
import { Evening } from './cycle.js';

const W = 1672, H = 941;              // the picture, pixels (all positions below are in them, y down)
const BASE = new URL('../../assets/menu/', import.meta.url).href;
// fires and bright spots in the city (sparks rise from them; explosions happen near them)
const FIRES = [[860, 576], [1252, 548], [1330, 522], [1398, 503], [1452, 552], [816, 490], [1290, 526], [905, 600], [1238, 560], [1160, 590]];
// where the man looks, in turn: [left/right, up/down, how long he holds it (s)]
const GLANCES = [[-1, -0.7, [2.5, 4.5]], [-0.7, 0.6, [3, 5]], [-0.25, 0.8, [2.5, 4.5]], [0.9, 0.35, [2.5, 4]], [0, 0, [3, 6]], [0.5, -0.4, [2, 3.5]]];
const BOOMS = [[700, 520], [880, 560], [1300, 540], [1420, 520], [600, 600], [1510, 560], [780, 480]];

const VERT = 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tImg, tMask, tFx, tSun, tBeam, tTitle;
uniform vec2 uRes, uOff; uniform float uK;
uniform float uTime, uE, uNight, uDusk, uFade, uSpot, uBeam, uRotor, uFlash;
uniform vec2 uWind, uMouse, uHeli, uLook;
uniform float uBreath;
uniform vec3 uBoom;
const vec2 IMG = vec2( ${W}.0, ${H}.0 );
const vec2 SUN = vec2( 738.0, 355.0 );
const float HOR = 372.0;
const vec2 BEAM_A = vec2( 345.0, 172.0 );
const vec2 HUB = vec2( 340.0, 101.0 );

vec2 tuv( vec2 p ) { return vec2( p.x / IMG.x, 1.0 - p.y / IMG.y ); }
float h12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( h12( i ), h12( i + vec2( 1.0, 0.0 ) ), f.x ), mix( h12( i + vec2( 0.0, 1.0 ) ), h12( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
float fbm( vec2 p ) { float s = 0.0, a = 0.5; for ( int i = 0; i < 4; i ++ ) { s += a * vn( p ); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
vec3 toLin( vec3 c ) { return pow( max( c, 0.0 ), vec3( 2.2 ) ); }
vec3 toSrgb( vec3 c ) { return pow( max( c, 0.0 ), vec3( 1.0 / 2.2 ) ); }
float lumi( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
// the picture, less its painted searchlight (keyart_nobeam.png: picture pixels 300..660 x 176..560; the shader draws one that sweeps)
// and its painted title (keyart_notitle.png: 30..840 x 590..905; the menu sets the title as live text)
vec3 img( vec2 p ) {
  vec2 q = clamp( p, vec2( 0.5 ), IMG - 0.5 );
  vec3 c = texture2D( tImg, tuv( q ) ).rgb;
  if ( q.x > 300.0 && q.x < 660.0 && q.y > 176.0 && q.y < 560.0 ) {
    vec4 b = texture2D( tBeam, vec2( ( q.x - 300.0 ) / 360.0, 1.0 - ( q.y - 176.0 ) / 384.0 ) );
    c = mix( c, b.rgb, b.a );
  }
  if ( q.x > 30.0 && q.x < 840.0 && q.y > 590.0 && q.y < 905.0 ) {
    vec4 b = texture2D( tTitle, vec2( ( q.x - 30.0 ) / 810.0, 1.0 - ( q.y - 590.0 ) / 315.0 ) );
    c = mix( c, b.rgb, b.a );
  }
  return c;
}

void main() {
  vec2 fc = vec2( gl_FragCoord.x, uRes.y - gl_FragCoord.y );
  vec2 p = ( fc - uOff ) / uK;                       // this pixel in the picture
  float edge = min( min( p.x, IMG.x - p.x ), min( p.y, IMG.y - p.y ) );
  if ( edge < -1.0 ) { gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); return; }
  vec2 pc = clamp( p, vec2( 0.5 ), IMG - 0.5 );
  vec4 M = texture2D( tMask, tuv( pc ) ), F = texture2D( tFx, tuv( pc ) );
  float t = uTime, wind = uWind.x, gust = uWind.y;
  // (M.g: 1 on the man, 0.8 on a halo round him: what moves when he moves, so that he can move into the sky beside him)
  float man = clamp( ( M.g - 0.8 ) * 5.0, 0.0, 1.0 ), mw = smoothstep( 0.0, 0.8, M.g ), fol = M.b * ( 1.0 - man ), sky = M.r, sea = F.b;

  // ---------------------------------------------------------------- what moves (c: how far this pixel's content has moved)
  vec2 c = vec2( 0.0 );
  // the trees on the left bend from their feet, leaning further in the gusts; their leaves thrash
  float wl = fol * smoothstep( 420.0, 260.0, p.x ), hl = clamp( ( 730.0 - p.y ) / 730.0, 0.0, 1.0 );
  float swl = sin( t * 1.35 + p.y * 0.004 ) * 0.5 + sin( t * 2.6 + 1.3 + p.x * 0.012 ) * 0.22 + ( vn( vec2( t * 0.9, p.y * 0.008 ) ) - 0.5 ) * 0.8 + gust * 0.5;
  c.x += wl * hl * hl * swl * ( 6.0 + 11.0 * wind );
  c += wl * hl * ( vec2( vn( p * 0.045 + t * 3.2 ), vn( p * 0.045 - t * 2.9 ) ) - 0.5 ) * ( 1.6 + 4.0 * gust );
  // the banana leaves on the right swing about their stem, and their torn edges flutter
  float wr = fol * smoothstep( 1240.0, 1360.0, p.x ) * smoothstep( 760.0, 640.0, p.y );
  vec2 rv = p - vec2( 1590.0, 640.0 );
  float ra = ( sin( t * 1.1 ) * 0.6 + sin( t * 2.3 + 2.0 ) * 0.3 + vn( vec2( t * 0.8, 3.0 ) ) - 0.5 + gust * 0.4 ) * ( 0.009 + 0.016 * wind );
  c += wr * vec2( - rv.y, rv.x ) * ra;
  c += wr * ( vec2( vn( p * 0.03 + t * 3.0 ), vn( p * 0.03 - t * 2.6 ) ) - 0.5 ) * ( 2.0 + 5.0 * gust ) * smoothstep( 0.0, 500.0, length( rv ) );
  // the grass along the bottom: waves running through it
  float wg = fol * smoothstep( 640.0, 760.0, p.y ) * ( 1.0 - wr );
  c.x += wg * ( vn( vec2( p.x * 0.025 - t * ( 1.4 + 1.5 * wind ), p.y * 0.06 ) ) - 0.5 ) * ( 3.0 + 5.0 * wind );
  // the man: he breathes hard (his shoulders and head heave, his back widens); he looks about him (uLook: x left/right, y up/down,
  // from update(), sprung so that each glance starts and stops softly): the head turns and tilts, the shoulders turn after it and dip
  // to that side, his weight goes with them; the wind is in his hair and shirt, the hand with the pistol is never quite still
  float up = mw * smoothstep( 540.0, 300.0, p.y );
  c.y -= up * uBreath * 4.2;
  c.x += mw * ( p.x - 1095.0 ) * 0.013 * uBreath * smoothstep( 160.0, 250.0, p.y ) * smoothstep( 540.0, 380.0, p.y );
  float lift = clamp( ( 941.0 - p.y ) / 800.0, 0.0, 1.0 );
  c.x += mw * lift * ( ( sin( t * 0.33 ) * 0.7 + sin( t * 0.19 + 1.0 ) * 0.4 ) * 3.2 + uLook.x * 3.0 );
  float torso = mw * smoothstep( 500.0, 270.0, p.y );
  vec2 tv = p - vec2( 1095.0, 360.0 ); float ta = uLook.x * 0.022;
  c += torso * ( vec2( cos( ta ) * tv.x - sin( ta ) * tv.y, sin( ta ) * tv.x + cos( ta ) * tv.y ) - tv + vec2( uLook.x * 4.0, uLook.y * 1.2 ) );
  float hd = mw * smoothstep( 248.0, 204.0, p.y ) * smoothstep( 1184.0, 1150.0, p.x );
  vec2 hv = p - vec2( 1092.0, 228.0 ); float ha = uLook.x * 0.075 - uLook.y * 0.02;
  c += hd * ( vec2( cos( ha ) * hv.x - sin( ha ) * hv.y, sin( ha ) * hv.x + cos( ha ) * hv.y ) - hv + vec2( uLook.x * 7.5, uLook.y * 3.5 ) );
  c += man * smoothstep( 180.0, 145.0, p.y ) * ( vec2( vn( p * 0.2 + t * 4.0 ), vn( p * 0.2 - t * 3.6 ) ) - 0.5 ) * ( 0.8 + 2.0 * wind );
  c.x += man * smoothstep( 235.0, 280.0, p.y ) * smoothstep( 560.0, 480.0, p.y ) * ( vn( vec2( p.y * 0.05 - t * 2.6, p.x * 0.02 ) ) - 0.5 ) * ( 0.8 + 1.8 * wind );
  c += mw * smoothstep( 1176.0, 1196.0, p.x ) * smoothstep( 430.0, 380.0, p.y ) * vec2( sin( t * 0.9 ) * 0.8 + sin( t * 2.3 ) * 0.3, sin( t * 0.71 + 1.0 ) * 0.9 + uBreath * 1.5 );
  // the helicopter hovers
  c += M.a * uHeli;
  // the sea's swell
  c.x += sea * sin( p.y * 0.85 - t * 1.7 + vn( p * 0.02 ) * 6.0 ) * 0.55;
  // the mouse: the near things lean against the far
  c += uMouse * ( fol * 5.0 + mw * 2.6 + M.a * 1.4 + sea * 0.4 );
  // drift: clouds, fog banks, smoke (up), the sea; never the sun itself
  float sunCore = smoothstep( 60.0, 25.0, length( p - SUN ) );
  vec2 flow = F.r * vec2( 5.0, - 34.0 ) + sky * ( 1.0 - sunCore ) * vec2( 16.0, 0.0 ) + F.g * vec2( 70.0, - 5.0 ) + sea * vec2( 4.0, 0.0 );
  flow *= 0.7 + 0.6 * vn( p * 0.006 + 3.0 );
  float ph0 = fract( t / 16.0 + vn( p * 0.003 ) * 0.7 ), ph1 = fract( ph0 + 0.5 );
  vec3 col = mix( img( p - c - flow * ( ph0 - 0.5 ) ), img( p - c - flow * ( ph1 - 0.5 ) ), abs( ph0 * 2.0 - 1.0 ) );
  float lm = lumi( col );
  vec3 L = toLin( col );

  // ---------------------------------------------------------------- what burns and shines
  float city = smoothstep( 378.0, 410.0, p.y ) * smoothstep( 780.0, 690.0, p.y ) * ( 1.0 - man ) * ( 1.0 - fol * 0.7 );
  // (a light is a point brighter than what is round it; a fire is that, or a patch of hot, saturated orange: never the sea, never a fog bank)
  float lc = 0.0;
  if ( city > 0.01 ) { vec2 q = p - c; lc = lm - lumi( img( q + vec2( 5.0, 0.0 ) ) + img( q - vec2( 5.0, 0.0 ) ) + img( q + vec2( 0.0, 4.0 ) ) + img( q - vec2( 0.0, 4.0 ) ) ) * 0.25; }
  float fire = city * ( 1.0 - sea ) * max( smoothstep( 0.3, 0.6, col.r ) * smoothstep( 0.12, 0.3, col.r - col.b ) * smoothstep( 0.02, 0.1, lc ),
                                         smoothstep( 0.55, 0.8, col.r ) * smoothstep( 0.25, 0.4, col.r - col.g ) );
  float fl = 0.55 + 0.9 * vn( p * 0.06 + vec2( 0.0, - t * 2.6 ) ) * vn( p * 0.013 + vec2( t * 0.7, 0.0 ) );
  vec2 cell = floor( p / 3.0 );
  float twk = h12( cell + floor( t * ( 3.0 + 5.0 * h12( cell ) ) ) );
  float pt = city * ( 1.0 - sea ) * smoothstep( 0.04, 0.16, lc ) * ( 1.0 - fire );
  L *= 1.0 + fire * ( fl - 0.75 ) * 1.1 + pt * ( twk - 0.5 ) * 0.5;
  // the sun's road on the sea glitters; the sun breathes a little
  float sd = length( p - SUN );
  float road = smoothstep( 34.0, 4.0, abs( p.x - SUN.x + sin( p.y * 0.3 + t ) * 2.0 ) ) * smoothstep( 374.0, 382.0, p.y ) * smoothstep( 490.0, 420.0, p.y );
  L += vec3( 1.0, 0.55, 0.2 ) * road * pow( vn( vec2( p.x * 0.35 + t * 0.3, p.y * 1.1 - t * 2.2 ) ), 6.0 ) * 1.6 * ( 1.0 - uDusk );
  L *= 1.0 + smoothstep( 140.0, 0.0, sd ) * 0.05 * sin( t * 1.1 ) * ( 1.0 - uDusk );

  // ---------------------------------------------------------------- the evening
  // the painted sun gives way to one that sinks into the sea: its disc and its road go (keyart_nosun.png: the sea and sky beside them),
  // its glow fades
  float set = smoothstep( 0.01, 0.08, uE );
  if ( set > 0.0 ) {
    vec2 q = p - c;
    if ( q.x > 650.0 && q.x < 830.0 && q.y > 290.0 && q.y < 500.0 ) {
      vec4 ns = texture2D( tSun, vec2( ( q.x - 650.0 ) / 180.0, 1.0 - ( q.y - 290.0 ) / 210.0 ) );
      L = mix( L, toLin( ns.rgb ), ns.a * set );
    }
    L *= 1.0 - exp( - sd * sd / 22500.0 ) * 0.45 * smoothstep( 0.05, 0.3, uE );
    float sy = SUN.y + 34.0 * smoothstep( 0.01, 0.16, uE );
    float disc = smoothstep( 12.5, 10.0, length( p - vec2( SUN.x, sy ) ) ) * step( p.y, HOR ) * sky;
    L = mix( L, vec3( 1.0, 0.72, 0.42 ) * 1.4, disc * set * ( 1.0 - smoothstep( 0.1, 0.17, uE ) ) );
  }
  float k1 = smoothstep( 0.02, 0.4, uE ), k2 = smoothstep( 0.3, 1.0, uE );
  float cloud = smoothstep( 0.1, 0.32, lm );
  // one grade for the whole picture (a split at the horizon would draw a line through him and the trees): dusk turns the reds purple,
  // night keeps only the shape of the light, dim and blue; the sky's own glow along the horizon; the lamps and the fires burn on
  float s = lumi( L );
  vec3 Ld = L * vec3( 0.6, 0.33, 0.45 ) + vec3( 0.010, 0.004, 0.014 ) * sky;
  vec3 Ln = vec3( 0.0026, 0.0042, 0.011 ) * ( 0.4 + 0.6 * sky ) + pow( s, 0.85 ) * vec3( 0.068, 0.082, 0.155 )
          + vec3( 0.045, 0.022, 0.015 ) * exp( - abs( HOR - p.y ) / 45.0 ) * sky;
  vec3 Lg = mix( mix( L, Ld, k1 ), Ln, k2 );
  float lights = clamp( fire + pt, 0.0, 1.0 );
  L = mix( Lg, L * ( 1.0 + 0.8 * k2 ), lights );
  // the moon rising, the stars between the clouds, the moon's road on the sea
  vec2 mp = vec2( 565.0, mix( 330.0, 84.0, smoothstep( 0.3, 1.0, uE ) ) );
  float md = length( p - mp ), mUp = smoothstep( 0.35, 0.8, uE );
  L += sky * step( p.y, HOR ) * mUp * vec3( 0.85, 0.9, 1.0 ) * ( smoothstep( 9.5, 7.5, md ) * 1.1 + exp( - md * md / 3600.0 ) * 0.05 + exp( - md / 170.0 ) * 0.025 );
  vec2 sc = floor( p / 2.5 );
  float star = step( 0.9965, h12( sc ) ) * ( 0.55 + 0.45 * sin( t * ( 1.0 + h12( sc + 3.0 ) * 3.0 ) + h12( sc ) * 20.0 ) );
  L += sky * star * vec3( 0.7, 0.76, 1.0 ) * 0.45 * uNight * ( 1.0 - cloud ) * smoothstep( HOR - 20.0, HOR - 90.0, p.y );
  L += sea * vec3( 0.55, 0.62, 0.9 ) * smoothstep( 44.0, 0.0, abs( p.x - 565.0 + sin( p.y * 0.4 + t ) * 3.0 ) ) * smoothstep( 470.0, 380.0, p.y )
       * ( 0.02 + pow( vn( vec2( p.x * 0.25 - t * 0.2, p.y * 0.9 - t * 1.4 ) ), 4.0 ) * 0.12 ) * mUp;
  // fog rolling over the ground in layers: wisps that drift with the wind and curl as they go (thickest where the picture has its
  // fog banks, and under the trees on the left); never over the title or him
  float fz = smoothstep( 400.0, 470.0, p.y ) * smoothstep( 800.0, 640.0, p.y ) * ( 1.0 - man );
  fz *= 0.45 + 0.9 * F.g + 0.35 * smoothstep( 760.0, 300.0, p.x );
  vec2 fq = vec2( p.x * 0.0042, p.y * 0.011 );
  vec2 fw = vec2( fbm( fq * 1.3 + vec2( t * 0.045, 0.0 ) ), fbm( fq * 1.3 + vec2( 5.2, - t * 0.035 ) ) );
  float f1 = fbm( fq + fw * 1.4 + vec2( - t * ( 0.05 + 0.03 * wind ), 0.0 ) );
  float f2 = fbm( fq * 1.9 + fw * 0.8 + vec2( - t * 0.085 + 7.0, t * 0.01 ) );
  float fogA = fz * ( smoothstep( 0.42, 0.78, f1 ) * 0.65 + smoothstep( 0.5, 0.85, f2 ) * 0.35 );
  vec3 fogC = mix( mix( vec3( 0.14, 0.056, 0.021 ), vec3( 0.045, 0.022, 0.04 ), k1 ), vec3( 0.012, 0.016, 0.03 ), k2 );
  L = mix( L, fogC, fogA * 0.45 ) + fogC * fogA * 0.12;
  // the searchlight: from the lamp under the helicopter it swings left and right over the city (uBeam: its angle from straight down),
  // dust drifting through it, a pool of light where it lands, the fog lit round it; behind the trees' leaves, never over him
  vec2 L0 = BEAM_A + uHeli, bd = vec2( sin( uBeam ), cos( uBeam ) );
  vec2 bv = p - L0;
  float along = dot( bv, bd ), side = bv.x * bd.y - bv.y * bd.x;
  float lenB = ( 512.0 + 18.0 * sin( t * 0.21 ) - L0.y ) / bd.y;
  float hwB = 5.0 + along * 0.105;
  float cone = ( exp( - side * side / ( hwB * hwB ) * 1.6 ) + exp( - side * side / ( hwB * hwB ) * 0.25 ) * 0.18 )
             * smoothstep( 0.0, 14.0, along ) * smoothstep( lenB + 20.0, lenB - 60.0, along );
  float occ = ( 1.0 - smoothstep( 0.4, 0.9, fol ) * smoothstep( 0.16, 0.05, lm ) ) * ( 1.0 - man );
  float dust = 0.7 + 0.6 * fbm( vec2( along * 0.02 - t * 0.35, side * 0.05 + t * 0.12 ) );
  vec3 bcol = mix( vec3( 1.0, 0.92, 0.8 ), vec3( 0.8, 0.88, 1.0 ), k2 );
  vec2 pq = ( p - L0 - bd * lenB ) / vec2( 46.0 + lenB * 0.05, 13.0 );
  float pool = exp( - dot( pq, pq ) * 1.4 ) * occ;
  L += bcol * cone * occ * dust * 0.17 * exp( - along / 260.0 ) * ( 1.0 - 0.15 * k2 );
  L = L * ( 1.0 + pool * ( 1.6 + 3.0 * k2 ) ) + bcol * pool * ( 0.025 + 0.01 * k2 );
  L += bcol * fogA * ( cone * 0.6 + pool ) * 0.22 * occ;
  // the helicopter: rotor, beacon, strobe, the lamp
  vec2 hp = p - uHeli;
  vec2 rq = ( hp - HUB ) / vec2( 126.0, 19.0 ); float rr = length( rq );
  if ( rr < 1.05 ) {
    float ph = atan( rq.y, rq.x ), bl = 0.0;
    for ( int i = 0; i < 2; i ++ ) bl += exp( - mod( uRotor - ph + float( i ) * 3.14159, 6.28318 ) * 4.0 );
    L *= 1.0 - smoothstep( 1.02, 0.9, rr ) * smoothstep( 0.03, 0.12, rr ) * ( 0.03 + 0.4 * bl ) * ( 1.0 - 0.7 * k2 );
  }
  vec2 d1 = hp - vec2( 338.0, 113.0 ), d2 = hp - vec2( 280.0, 128.0 ), d3 = hp - vec2( 346.0, 171.0 );
  L += vec3( 1.0, 0.06, 0.02 ) * step( 0.8, fract( t * 0.9 ) ) * ( exp( - dot( d1, d1 ) / 8.0 ) * 2.0 + exp( - length( d1 ) / 16.0 ) * 0.1 );
  L += vec3( 1.0 ) * ( step( 0.95, fract( t * 0.66 ) ) + step( 0.95, fract( t * 0.66 - 0.1 ) ) ) * ( exp( - dot( d2, d2 ) / 6.0 ) * 2.5 + exp( - length( d2 ) / 18.0 ) * 0.12 );
  L += vec3( 0.8, 0.9, 1.0 ) * ( exp( - dot( d3, d3 ) / 30.0 ) * 0.5 + exp( - length( d3 ) / 22.0 ) * 0.06 ) * uSpot * ( 0.92 + 0.08 * sin( t * 31.0 ) ) * ( 0.4 + k2 );
  // heat lightning in the clouds; an explosion in the city
  L += sky * uFlash * vec3( 0.55, 0.6, 0.8 ) * ( 0.04 + cloud * 0.5 + s * 2.0 ) + uFlash * 0.004;
  float bmd = length( p - uBoom.xy );
  L += vec3( 1.0, 0.5, 0.15 ) * uBoom.z * ( exp( - bmd * bmd / 500.0 ) * 3.0 + exp( - bmd / 110.0 ) * 0.22 ) * ( 1.0 - man );
  L += sky * vec3( 0.6, 0.25, 0.08 ) * uBoom.z * 0.05;

  L += ( h12( fc + fract( t * 7.13 ) * 113.0 ) - 0.5 ) * 0.003;   // a breath of grain against banding in the night sky
  gl_FragColor = vec4( toSrgb( L ) * uFade * smoothstep( -1.0, 6.0, edge ), 1.0 );
}`;

// sparks and embers: points in the picture's pixels
const PVERT = /* glsl */ `
attribute float aSize; attribute vec4 aCol; attribute float aBehind;
uniform vec2 uRes, uOff; uniform float uK;
varying vec4 vCol; varying vec2 vP; varying float vBehind;
void main() {
  vec2 s = position.xy * uK + uOff;
  vP = position.xy; vCol = aCol; vBehind = aBehind;
  gl_Position = vec4( s.x / uRes.x * 2.0 - 1.0, 1.0 - s.y / uRes.y * 2.0, 0.0, 1.0 );
  gl_PointSize = max( 1.0, aSize * uK );
}`;
const PFRAG = /* glsl */ `
uniform sampler2D tMask; uniform float uFade;
varying vec4 vCol; varying vec2 vP; varying float vBehind;
void main() {
  vec2 q = gl_PointCoord - 0.5; float a = smoothstep( 0.5, 0.0, length( q ) );
  float man = clamp( ( texture2D( tMask, vec2( vP.x / ${W}.0, 1.0 - vP.y / ${H}.0 ) ).g - 0.8 ) * 5.0, 0.0, 1.0 );  // (sparks over the city pass behind him)
  a *= vCol.a * ( 1.0 - man * vBehind ) * uFade;
  gl_FragColor = vec4( vCol.rgb * a, 1.0 );
}`;

const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function drift(t, f, seed = 0) { return Math.sin(t * f + seed) * 0.6 + Math.sin(t * f * 2.31 + seed * 1.7) * 0.3 + Math.sin(t * f * 4.7 + seed * 3.1) * 0.1; }

export class LivingArt {
  constructor(renderer, quality = 'medium') {
    this.r = renderer;
    this.ev = new Evening();
    this.t = 0; this.fade = 0; this.fadeTo = 0; this.fadeRate = 0.5; this.ready = false;
    this.onBoom = null;
    this.mouse = new THREE.Vector2(); this.mouseT = new THREE.Vector2();
    this.size = new THREE.Vector2();
    this.wind = { x: 0.5, y: 0, gust: 0, next: rnd(3, 8) };
    this.breath = { ph: 0, rate: 2.6, depth: 1 }; this.look = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, k: 2.6, g: 4, next: rnd(1.5, 3) };
    this.rotor = 0; this.flash = 0; this.bolt = null; this.nextBolt = rnd(15, 30);
    this.boom = new THREE.Vector3(0, 0, 0); this.nextBoom = rnd(25, 45);
    this.quality = quality;

    const tex = (file, srgbData) => {
      const t = new THREE.TextureLoader().load(BASE + file, () => { if (++this.loaded === 6) { this.ready = true; this.fadeTo = 1; } });
      t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
      if (srgbData) t.anisotropy = 1;
      return t;
    };
    this.loaded = 0;
    this.tImg = tex('keyart.webp', true); this.tMask = tex('keyart_masks.png'); this.tFx = tex('keyart_fx.png'); this.tSun = tex('keyart_nosun.png'); this.tBeam = tex('keyart_nobeam.png'); this.tTitle = tex('keyart_notitle.png');
    this.u = {
      tImg: { value: this.tImg }, tMask: { value: this.tMask }, tFx: { value: this.tFx }, tSun: { value: this.tSun }, tBeam: { value: this.tBeam }, tTitle: { value: this.tTitle },
      uRes: { value: new THREE.Vector2(1, 1) }, uOff: { value: new THREE.Vector2() }, uK: { value: 1 },
      uTime: { value: 0 }, uE: { value: 0 }, uNight: { value: 0 }, uDusk: { value: 0 }, uFade: { value: 0 }, uSpot: { value: 0.4 },
      uBeam: { value: 0 }, uRotor: { value: 0 }, uFlash: { value: 0 },
      uWind: { value: new THREE.Vector2(0.5, 0) }, uLook: { value: new THREE.Vector2() }, uBreath: { value: 0 }, uMouse: { value: new THREE.Vector2() }, uHeli: { value: new THREE.Vector2() },
      uBoom: { value: this.boom },
    };
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false }));
    this.quad.frustumCulled = false; this.scene.add(this.quad);

    // sparks over the fires, embers and dust in the air
    const N = (this.N = 260);
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 4); this.siz = new Float32Array(N); this.beh = new Float32Array(N);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aBehind', new THREE.BufferAttribute(this.beh, 1).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uRes: this.u.uRes, uOff: this.u.uOff, uK: this.u.uK, tMask: this.u.tMask, uFade: this.u.uFade },
      vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.pts.frustumCulled = false; this.scene.add(this.pts);
    this.parts = Array.from({ length: N }, (_, i) => this.spawn({ kind: i < 120 ? 'spark' : i < 200 ? 'ember' : 'dust' }, true));

    // for the soundscape (audio.js works in metres round a listener looking down -z): where things are heard from
    this.camera = new THREE.PerspectiveCamera(); this.camera.updateMatrixWorld();
    this.heliHome = new THREE.Vector3(-55, 24, -70); this.heliPos = this.heliHome.clone();
    this.police = [
      { x: -700, y: -130, z: -900, vx: 14, vz: 0 }, { x: 300, y: -130, z: -1300, vx: -11, vz: 2 }, { x: 900, y: -130, z: -700, vx: -9, vz: -3 },
    ];
  }

  /** Picture pixel → metres round the listener (for the sound of something seen there). */
  world(x, y) {
    const far = 450 + (1 - smooth(380, 760, y)) * 1200;
    return new THREE.Vector3((x / W - 0.55) * far * 1.1, -130, -far);
  }

  spawn(p, first = false) {
    const k = p.kind;
    if (k === 'spark') {
      const f = FIRES[Math.floor(Math.random() * FIRES.length)];
      p.x = f[0] + rnd(-10, 10); p.y = f[1] + rnd(-4, 4); p.vx = rnd(-3, 3); p.vy = rnd(-22, -8);
      p.life = rnd(1.5, 4.5); p.size = rnd(1.1, 2.3); p.c = [1, rnd(0.35, 0.6), rnd(0.08, 0.2)]; p.a = rnd(0.5, 1); p.behind = 1;
    } else if (k === 'ember') {
      p.x = rnd(380, 1660); p.y = rnd(520, 930); if (p.x < 840 && p.y > 590) p.x += 840; // (never over the title)
      p.vx = rnd(-4, 6); p.vy = rnd(-12, -3);
      p.life = rnd(4, 10); p.size = rnd(1.6, 3.6); p.c = [1, rnd(0.4, 0.62), rnd(0.12, 0.25)]; p.a = rnd(0.25, 0.7); p.behind = 0;
    } else if (k === 'burst') {
      p.vx = rnd(-60, 60); p.vy = rnd(-90, -15); p.life = rnd(0.8, 2.2); p.size = rnd(1.4, 2.8); p.c = [1, rnd(0.45, 0.75), rnd(0.1, 0.3)]; p.a = 1; p.behind = 1;
    } else {
      p.x = rnd(300, 1650); p.y = rnd(300, 900); p.vx = rnd(-2, 3); p.vy = rnd(-2, 1);
      p.life = rnd(6, 14); p.size = rnd(0.9, 1.8); p.c = [1, 0.78, 0.55]; p.a = rnd(0.12, 0.3); p.behind = 0;
    }
    p.age = first ? Math.random() * p.life : 0; p.seed = Math.random() * 100;
    return p;
  }

  pointer(x, y) { this.mouseT.set(-x, y); }
  setQuality(name) { this.quality = name; }

  update(dt) {
    dt = Math.min(dt, 0.1);
    const t = (this.t += dt), ev = this.ev, u = this.u;
    ev.update(dt);
    // the wind: a steady breeze with gusts that build and die away
    const w = this.wind;
    w.next -= dt; w.hold = (w.hold || 0) - dt;
    if (w.next < 0) { w.gust = rnd(0.55, 1); w.hold = rnd(2, 4.5); w.next = rnd(5, 12); }
    const target = w.hold > 0 ? w.gust : 0;
    w.y += (target - w.y) * (1 - Math.exp(-dt * (target > w.y ? 0.9 : 0.35)));
    w.x = Math.min(1, 0.38 + 0.18 * (drift(t, 0.05, 2) * 0.5 + 0.5) + 0.45 * w.y);
    u.uWind.value.set(w.x, w.y);
    // the helicopter holds its place, drifting a little; the rotor turns; the lamp sweeps
    const hx = drift(t, 0.47, 1) * 2.4, hy = drift(t, 0.71, 4) * 2.0;
    u.uHeli.value.set(hx, hy);
    this.heliPos.set(this.heliHome.x + hx * 0.2, this.heliHome.y - hy * 0.2, this.heliHome.z);
    this.rotor = (this.rotor + dt * Math.PI * 2 * 1.6) % (Math.PI * 2); u.uRotor.value = this.rotor;
    // the searchlight swings across the city, from just below the helicopter (left) to the middle of the city (right), and back:
    // not quite evenly, the way a man in the door would search with it
    u.uBeam.value = 0.47 + 0.4 * Math.sin(t * 0.36 + 0.5 * Math.sin(t * 0.11)) + 0.05 * Math.sin(t * 1.3 + 2);
    // the man: hard breaths, each a little different (an in-breath quicker than the out-breath); now and then he looks about him
    const b = this.breath;
    b.ph += dt * b.rate;
    if (b.ph > Math.PI * 2) { b.ph -= Math.PI * 2; b.rate = rnd(2.3, 3.0); b.depth = rnd(0.75, 1.2); }
    const bs = Math.sin(b.ph - Math.PI / 2) * 0.5 + 0.5;
    u.uBreath.value = b.depth * (b.ph < Math.PI * 0.8 ? smooth(0, 1, b.ph / (Math.PI * 0.8)) : smooth(0, 1, 1 - (b.ph - Math.PI * 0.8) / (Math.PI * 1.2))) * 0.85 + bs * 0.15;
    const lk = this.look;
    lk.next -= dt;
    if (lk.next < 0) {
      // where he looks: up at the helicopter, down over the city, across at the fires on the right, back ahead; never twice the same
      let g; do g = Math.floor(Math.random() * GLANCES.length); while (g === lk.g);
      const [gx, gy, hold] = GLANCES[(lk.g = g)];
      lk.tx = gx + rnd(-0.12, 0.12); lk.ty = gy + rnd(-0.1, 0.1); lk.next = rnd(hold[0], hold[1]); lk.k = rnd(2.2, 3.2);
    }
    // a critically damped spring: each glance eases in and settles without a jolt
    const k = lk.k, sub = Math.ceil(dt / 0.01), h = dt / sub;
    for (let i = 0; i < sub; i++) {
      lk.vx += (k * k * (lk.tx - lk.x) - 2 * k * lk.vx) * h; lk.x += lk.vx * h;
      lk.vy += (k * k * (lk.ty - lk.y) - 2 * k * lk.vy) * h; lk.y += lk.vy * h;
    }
    u.uLook.value.set(lk.x, lk.y);
    // the evening
    u.uTime.value = t % 10000; u.uE.value = ev.e; u.uNight.value = ev.night; u.uDusk.value = ev.dusk; u.uSpot.value = ev.spot;
    // heat lightning at night: a flicker, twice or three times
    this.nextBolt -= dt;
    if (this.nextBolt < 0) {
      this.nextBolt = rnd(18, 50);
      if (ev.night > 0.3) this.bolt = { t: 0, k: rnd(0.5, 1) * ev.night, pulses: [0, rnd(0.12, 0.2), rnd(0.3, 0.55)] };
    }
    let fl = 0;
    if (this.bolt) {
      const b = this.bolt; b.t += dt;
      for (const at of b.pulses) { const x = b.t - at; if (x > 0) fl += Math.exp(-x * 14) * (x < 0.04 ? x / 0.04 : 1); }
      fl *= b.k; if (b.t > 1.5) this.bolt = null;
    }
    u.uFlash.value = fl;
    // now and then something goes up in the city
    this.nextBoom -= dt;
    if (this.nextBoom < 0) {
      this.nextBoom = rnd(70, 160);
      const [bx, by] = BOOMS[Math.floor(Math.random() * BOOMS.length)];
      this.boom.set(bx + rnd(-20, 20), by + rnd(-10, 10), 1);
      let n = 0;
      for (const p of this.parts) if (p.kind === 'spark' && n < 36) { n++; p.kind = 'burst'; this.spawn(p); p.x = this.boom.x; p.y = this.boom.y; }
      const at = this.world(this.boom.x, this.boom.y);
      this.onBoom?.(at, at.length());
    }
    this.boom.z *= Math.exp(-dt * 2.2);
    // the virtual patrol cars (heard, not seen)
    for (const c of this.police) { c.x += c.vx * dt; c.z += c.vz * dt; if (c.x > 1100) c.x = -1100; if (c.x < -1100) c.x = 1100; }
    // the mouse
    this.mouse.lerp(this.mouseT, 1 - Math.exp(-dt * 2.5));
    u.uMouse.value.copy(this.mouse);
    this.fade += (this.fadeTo - this.fade) * (1 - Math.exp(-dt * this.fadeRate * 3));
    u.uFade.value = this.fade;
    this.layout();
    this.particles(dt, ev);
  }

  /** Fit the picture to the screen: fill it, cropping at most ~15% of the picture; past that, letterbox. */
  layout() {
    const s = this.r.getDrawingBufferSize(this.size), u = this.u;
    const cover = Math.max(s.x / W, s.y / H), contain = Math.min(s.x / W, s.y / H);
    const k = Math.min(cover, contain * 1.18);
    u.uK.value = k; u.uRes.value.copy(s);
    // where the crop falls: keep the title (left) and the man in; letterboxing is centred
    const fx = W * k > s.x ? 0.25 : 0.5, fy = H * k > s.y ? 0.55 : 0.5;
    let oy = (s.y - H * k) * fy;
    if (H * k > s.y) oy = Math.max(s.y - H * k, Math.min(oy, s.y - 885 * k));   // (never crop into the title: it reaches y 885)
    u.uOff.value.set((s.x - W * k) * fx, oy);
    // the same placement in CSS pixels, for what is laid over the picture (the title)
    const css = s.x / Math.max(1, this.r.domElement.clientWidth);
    this.place = { k: k / css, x: u.uOff.value.x / css, y: u.uOff.value.y / css };
  }

  particles(dt, ev) {
    const P = this.pos, C = this.col, S = this.siz, B = this.beh, wx = this.wind.x, night = ev.night;
    const n = this.quality === 'low' ? 140 : this.N;
    for (let i = 0; i < this.N; i++) {
      const p = this.parts[i];
      p.age += dt;
      if (p.age > p.life) { if (p.kind === 'burst') p.kind = 'spark'; this.spawn(p); }
      const k = p.age / p.life, flick = 0.65 + 0.35 * Math.sin(this.t * (6 + (p.seed % 5)) + p.seed);
      if (p.kind === 'burst') p.vy += 40 * dt;   // (thrown up, they fall back)
      p.x += (p.vx + wx * (p.kind === 'spark' ? 9 : 6) + Math.sin(this.t * 0.8 + p.seed) * 3) * dt;
      p.y += p.vy * dt;
      let a = p.a * smooth(0, 0.15, k) * (1 - smooth(0.6, 1, k)) * (i < n ? 1 : 0);
      if (p.kind === 'dust') a *= 0.6 + 0.4 * (1 - night);
      else a *= flick * (0.75 + 0.5 * night);
      P[i * 3] = p.x; P[i * 3 + 1] = p.y; S[i] = p.size; B[i] = p.behind;
      C[i * 4] = p.c[0]; C[i * 4 + 1] = p.c[1]; C[i * 4 + 2] = p.c[2]; C[i * 4 + 3] = a;
    }
    const g = this.pts.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aCol.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aBehind.needsUpdate = true;
  }

  render() {
    this.r.setRenderTarget(null);
    this.r.render(this.scene, this.cam);
  }

  get sources() { return { heli: this.heliPos, police: this.police, gust: this.wind.y, wind: this.wind.x, evening: this.ev, camera: this.camera }; }

  dispose() {
    this.quad.geometry.dispose(); this.quad.material.dispose();
    this.pts.geometry.dispose(); this.pts.material.dispose();
    this.tImg.dispose(); this.tMask.dispose(); this.tFx.dispose(); this.tSun.dispose(); this.tBeam.dispose(); this.tTitle.dispose();
    this.scene.clear();
  }
}
