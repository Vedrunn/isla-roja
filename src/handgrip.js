// The hands of a person modelled in Blender are made with the fingers straight, which cannot hold anything. This curls the four fingers of both
// hands round a grip, when the model is loaded: each finger is bent along a circular arc about the knuckle line (the way Blender's Bend modifier does it),
// the thumb and the palm stay put. The grip's own size is what the arc radius is chosen for (a pistol's front strap), so weaponrig.js can put a gun
// in the hand and the fingers close round it. Bones: left hand 8, right hand 12 (rig.js). Rest pose, metres; the character faces +z, its left is +x.
export const GRIP = {
  knuckle: 0.815,        // height of the knuckle line in the rest pose
  centre: 0.2645,        // distance of the finger line from the middle of the body (x)
  slope: 0.43,           // how far the fingers drift towards the palm as they go down, per metre of length
  radius: 0.0225,        // radius of the curl (the finger's centre line): the right hand closes on a pistol grip
  radiusLeft: 0.029,     // the left hand holds the fat things (a handguard, a foregrip, a pump): its fingers curl a little wider
  angle: 2.7,            // how far the fingers go round (radians), the last part of each finger runs straight on
  thumb: 0.0,            // reserved
};

const LEFT_HAND = 8, RIGHT_HAND = 12;

/**
 * Curl the fingers of one level of detail in place. `o` holds position, normal (Float32Array, xyz), skinIndex (Uint16Array, 4 per vertex),
 * skinWeight (Float32Array, 4 per vertex) and `count`.
 */
export function gripHands(o, G = GRIP) {
  if (o.gripped) return o;
  o.gripped = true;
  const { position: p, normal: nr, skinIndex: si, skinWeight: sw, count: n } = o;
  const phiMax = G.angle, yk = G.knuckle;
  for (let i = 0; i < n; i++) {
    let wl = 0, wr = 0;
    for (let k = 0; k < 4; k++) { const b = si[i * 4 + k]; if (b === LEFT_HAND) wl += sw[i * 4 + k]; else if (b === RIGHT_HAND) wr += sw[i * 4 + k]; }
    const side = wl > 0.5 ? 1 : wr > 0.5 ? -1 : 0;           // +1: left hand (x > 0), -1: right hand
    if (!side) continue;
    const y = p[i * 3 + 1];
    if (y >= yk) continue;
    const r = side > 0 ? G.radiusLeft ?? G.radius : G.radius;
    const sigma = -side, xc = side * G.centre;                  // the palm faces the body: towards -x for the left hand
    const s = yk - y, u = sigma * (p[i * 3] - (xc + sigma * G.slope * s));   // (the fingers hang a little curled in: measure from their own centre line)
    const phi = Math.min(s / r, phiMax), c = Math.cos(phi), sn = Math.sin(phi);
    const run = Math.max(0, s - r * phiMax);                    // straight on after the last bit of arc
    // centre line point, then the offset along the inward normal (-sin, cos)
    const cs = r * sn + run * c, cu = r * (1 - c) + run * sn;
    const ds = cs - u * sn, du = cu + u * c;
    p[i * 3] = xc + sigma * du; p[i * 3 + 1] = yk - ds;
    // the normal turns with the finger
    const nx = nr[i * 3], ny = nr[i * 3 + 1], a = -ny, b = sigma * nx;
    const a2 = a * c - b * sn, b2 = a * sn + b * c;
    nr[i * 3] = sigma * b2; nr[i * 3 + 1] = -a2;
  }
  return o;
}
