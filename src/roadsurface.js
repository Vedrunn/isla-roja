// What a car is driving on, for the solver's grip and rolling drag (handling.js SURFACES): the stone setts of the pavements and plazas are
// cobblestone, anywhere off every road (grass, beaten earth) is dirt, and an asphalt street is asphalt, or wet once the rain has soaked it.
// Asked a few times a second per car (main.js), never inside the physics tick: the road index allocates as it searches.
import { SURFACES } from './handling.js';

/**
 * roadIdx: nmroads.js roadIndex (onAny: metres from the edge of the nearest road, negative on it); sidewalks: sidewalks.js (pointIn);
 * wetness(): 0..1 how soaked the streets are (atmosphere.js Weather.wet).
 */
export function surfaceProbe({ roadIdx = null, sidewalks = null, wetness = () => 0 } = {}) {
  // the rain's asphalt: one shared profile, eased from dry to SURFACES.wet as the streets soak (no new object per car or per frame)
  const WET = { type: 'asphalt', grip: 1, rollingDrag: 1, jitter: 0 };
  let lastW = -1;
  const wetAsphalt = () => {
    const w = Math.max(0, Math.min(1, wetness() || 0));
    if (w !== lastW) {
      lastW = w; const k = Math.min(1, w / 0.6), A = SURFACES.asphalt, B = SURFACES.wet;
      WET.grip = A.grip + (B.grip - A.grip) * k; WET.rollingDrag = A.rollingDrag + (B.rollingDrag - A.rollingDrag) * k; WET.type = k > 0.5 ? 'wet' : 'asphalt';
    }
    return k0(WET);
  };
  const k0 = (s) => (s.grip === 1 ? SURFACES.asphalt : s);
  return (x, z) => {
    if (sidewalks?.pointIn(x, z)) return SURFACES.cobblestone;
    if (roadIdx && roadIdx.onAny(x, z) > 1.5) return SURFACES.dirt;
    return wetAsphalt();
  };
}
