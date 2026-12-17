// The title screen's evening: one slow loop from a red sunset over Havana into the night and back again.
//
// Everything that changes with the hour (sky, sea, sun and moon, the fog, the city's lights, the grade, the soundscape) reads one
// number, the "evening" e: 0 is the sun on the horizon, 1 the middle of the night. The loop is a timeline over CYCLE seconds:
//
//   hold at sunset ── sunset → dusk → night ── hold at night ── night → back to the sunset
//
// Each leg eases in and out (zero slope at both ends), so there is never a jump or a visible turn, and the loop closes on itself.
// The way back is the same evening played in reverse: the moon sinks back behind the hills and the sun climbs back to the horizon.
// The length of the whole loop is a setting (prefs.js `menuCycle`, minutes) and can be forced from the address bar: ?menucycle=90 (s).
import * as THREE from 'three';

/** Default length of one whole loop, seconds (sunset → night → sunset). */
export const CYCLE_SECONDS = 480;

// the legs of the loop as fractions of it: [start, end, e at start, e at end]
const LEGS = [
  [0.0, 0.125, 0.0, 0.04],    // the sun sits on the horizon, sinking very slowly
  [0.125, 0.5, 0.04, 1.0],    // sunset → dusk → night
  [0.5, 0.6875, 1.0, 1.0],    // night
  [0.6875, 1.0, 1.0, 0.0],    // and back to the sunset
];
const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The evening (0 sunset … 1 night) at loop position u (0..1). */
export function eveningAt(u) {
  u -= Math.floor(u);
  for (const [a, b, e0, e1] of LEGS) if (u <= b) return e0 + (e1 - e0) * smoother((u - a) / (b - a));
  return 0;
}

// ---------------------------------------------------------------- the palette through the evening
// Keys at these evenings; between them every colour is mixed in linear light with an eased weight.
// sun: the light of the sun (colour, intensity); glow: the sky round the sun; zen / hor: the top of the sky and the horizon;
// amb / gnd: hemisphere light (sky side, ground side); cl / cd: a cloud's lit and dark side; fog: the colour the haze takes in the shade;
// sea: deep water; ex: exposure.
const KEYS = [
  { e: 0.0,  zen: '#2c1512', hor: '#ff7a2a', glow: '#ff9c48', sun: ['#ffb26a', 3.4], amb: ['#7a4430', 0.9], gnd: '#2a140a', cl: '#ff9446', cd: '#3c1810', fog: '#b4582c', sea: '#1e0c06', ex: 1.0 },
  { e: 0.16, zen: '#24121a', hor: '#e2481e', glow: '#ff6a2c', sun: ['#ff6c34', 1.2], amb: ['#5a2c2a', 0.75], gnd: '#1e0e0a', cl: '#ff5a2c', cd: '#2e1210', fog: '#86321e', sea: '#160806', ex: 1.12 },
  { e: 0.38, zen: '#15112a', hor: '#8c2c36', glow: '#b8403c', sun: ['#9c3446', 0.22], amb: ['#3a2440', 0.55], gnd: '#120c12', cl: '#a8404c', cd: '#1a1020', fog: '#3e1e30', sea: '#0c0810', ex: 1.35 },
  { e: 0.64, zen: '#080b1e', hor: '#2c2242', glow: '#4a2848', sun: ['#4a2a50', 0.0], amb: ['#1c1e38', 0.42], gnd: '#0a0a12', cl: '#3e3a5a', cd: '#0c0c18', fog: '#1a1a30', sea: '#06070e', ex: 1.6 },
  { e: 1.0,  zen: '#02040b', hor: '#0e1426', glow: '#1a1c30', sun: ['#000000', 0.0], amb: ['#141c34', 0.36], gnd: '#06070c', cl: '#4c5a7a', cd: '#05060c', fog: '#0c1222', sea: '#030508', ex: 1.75 },
];
const lin = (hex) => new THREE.Color(hex); // (THREE.Color takes sRGB hex into linear: ColorManagement is on)
const K = KEYS.map((k) => ({
  e: k.e, zen: lin(k.zen), hor: lin(k.hor), glow: lin(k.glow), sun: lin(k.sun[0]).multiplyScalar(k.sun[1]), amb: lin(k.amb[0]).multiplyScalar(k.amb[1]),
  gnd: lin(k.gnd), cl: lin(k.cl), cd: lin(k.cd), fog: lin(k.fog), sea: lin(k.sea), ex: k.ex,
}));

const DEG = Math.PI / 180;
/** Where the sun and the moon stand in the sky: the camera looks down -z (west); the sun a little to the left, the moon to the right. */
const SUN_AZ = -0.3, MOON_AZ = 0.32;
const dirFrom = (az, el, out) => out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));

/**
 * The state of the evening for one frame: colours (THREE.Color, linear), directions (unit vectors, world), and the 0..1 weights the
 * scene's parts read. Made once and filled in place every frame.
 */
export class Evening {
  constructor() {
    this.u = 0; this.e = 0; this.time = 0;
    for (const k of ['zen', 'hor', 'glow', 'sun', 'amb', 'gnd', 'cl', 'cd', 'fog', 'sea', 'moon']) this[k] = new THREE.Color();
    this.sunDir = new THREE.Vector3(); this.moonDir = new THREE.Vector3(); this.sunLightDir = new THREE.Vector3();
    this.seconds = CYCLE_SECONDS;
    const q = Number(new URLSearchParams(location.search).get('menucycle'));
    this.forced = q > 5 ? q : 0;
    const at = Number(new URLSearchParams(location.search).get('menuat')); // (start at a point of the loop, 0..1: for checking the night)
    if (at >= 0 && at <= 1 && new URLSearchParams(location.search).has('menuat')) this.time = at * (this.forced || this.seconds);
    this.update(0);
  }
  /** Loop length in seconds (the setting); the place in the loop is kept as a fraction, so changing it never jumps. */
  setSeconds(s) { if (this.forced) return; const u = this.time / this.seconds; this.seconds = Math.max(30, s); this.time = u * this.seconds; }

  update(dt) {
    const S = this.forced || this.seconds;
    this.time = (this.time + dt) % S;
    this.u = this.time / S;
    const e = (this.e = eveningAt(this.u));
    // the palette
    let i = 0; while (i < K.length - 2 && e > K[i + 1].e) i++;
    const a = K[i], b = K[i + 1], w = smooth(a.e, b.e, e);
    for (const k of ['zen', 'hor', 'glow', 'sun', 'amb', 'gnd', 'cl', 'cd', 'fog', 'sea']) this[k].copy(a[k]).lerp(b[k], w);
    this.exposure = a.ex + (b.ex - a.ex) * w;
    // the sun: 1.6° up at the start, under the horizon by e 0.1, 20° down at night
    this.sunEl = (1.6 - 22 * Math.pow(e, 1.15)) * DEG;
    dirFrom(SUN_AZ, this.sunEl, this.sunDir);
    dirFrom(SUN_AZ, Math.max(this.sunEl, 3 * DEG), this.sunLightDir); // (the light that shades the ground never comes from under it)
    this.sunUp = smooth(-1.2 * DEG, 0.6 * DEG, this.sunEl);         // the disc above the horizon
    this.sunLight = this.sunUp;                                        // direct sunlight on the hill and the man
    // the moon rises from behind the hills on the right as the evening darkens
    this.moonEl = (-6 + 28 * smooth(0.28, 1.0, e)) * DEG;
    dirFrom(MOON_AZ, this.moonEl, this.moonDir);
    this.moonUp = smooth(-0.5 * DEG, 4 * DEG, this.moonEl);
    this.moon.setRGB(0.55, 0.64, 0.86).multiplyScalar(0.42 * this.moonUp * smooth(0.35, 0.8, e));
    // weights
    this.night = smooth(0.35, 0.95, e);           // stars, crickets, the night grade
    this.dusk = smooth(0.05, 0.4, e);             // the sun has gone
    this.lamps = smooth(0.12, 0.6, e);            // the street lamps come on one by one over this stretch (each has its own moment)
    this.windows = 0.25 + 0.75 * smooth(0.1, 0.7, e);
    this.spot = 0.35 + 0.65 * smooth(0.15, 0.7, e); // the searchlight is on all the time; at night it carries much further in the dark
    this.afterglow = smooth(0.0, 0.12, e) * (1 - smooth(0.3, 0.6, e)); // clouds lit red from below after the sun has set
  }
}
