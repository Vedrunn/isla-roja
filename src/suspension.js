// A car on its springs. Until now the body was glued to the ground: here it is a weight on four springs, one over each wheel, worked out live because it has to
// answer to the road under it. The springs only push: when the ground falls away faster than the car does, over the crest of a hill or off a kerb, they hang free,
// the car flies, and it lands on them. Everything is in the car's own frame: +z the nose, +x the driver's side. No three.js in here (tests/suspension.test.mjs).
const G = 9.81, STEP = 1 / 240, MOST = 2.4 * G;   // (the most a spring, its stop and the tyre under it pass on: a kerb taken at speed jolts the car, it does not launch it)
const lim = (v, a, b) => (v < a ? a : v > b ? b : v);

/** How a machine is sprung: `f` how quickly it bobs (Hz: a soft American saloon about once a second), `z` how soon that dies away (1: at once). */
export function springs(spec) {
  if (spec.len > 7) return { f: 1.15, z: 0.24 };                 // the bus wallows
  if (spec.wheelR >= 0.45) return { f: 1.75, z: 0.2 };           // army trucks: hard leaf springs, they hop
  if (spec.muscle || spec.wheelbase < 2.5) return { f: 1.7, z: 0.3 };
  return { f: 1.3, z: 0.22 };
}

export class Suspension {
  constructor(spec) {
    const { f, z } = springs(spec); this.w = 2 * Math.PI * f; this.z = z;
    this.sag = G / this.w ** 2;                                     // how far the springs are pressed in by the car's own weight: how far the body can rise before a wheel hangs free
    this.droop = Math.min(0.13, this.sag); this.bump = 0.09;         // a wheel drops this far under the body, and is stopped this far up
    this.X = [1, -1, 1, -1].map((s) => s * spec.wid * 0.4); this.Z = [1, 1, -1, -1].map((s) => s * spec.wheelbase / 2);
    this.kp = this.w ** 2 * (spec.pitchK ?? 0.0062); this.kr = this.w ** 2 * (spec.rollK ?? 0.0085);   // nose down under braking, over to the outside in a bend
    this.H = [0, 0, 0, 0]; this.wheel = [0, 0, 0, 0]; this.on = false; this.air = 0; this.landed = 0;
    this.y = this.p = this.r = 0; this.dy = this.dp = this.dr = 0;   // the body in the world; and against the ground it is over (what is drawn)
    this.vy = this.vp = this.vr = 0; this.fell = 0;
  }
  /** At rest on the ground given: its height, and its slope along and across. */
  reset(y, p, r) {
    Object.assign(this, { y, p, r, vy: 0, vp: 0, vr: 0, dy: 0, dp: 0, dr: 0, air: 0, fell: 0, on: true });
    for (let i = 0; i < 4; i++) { this.H[i] = y - p * this.Z[i] + r * this.X[i]; this.wheel[i] = 0; }
  }
  /** Out of sight: not worked out, and level when it is seen again. */
  rest() { this.on = false; this.dy = this.dp = this.dr = this.air = this.landed = this.fell = 0; this.wheel.fill(0); }
  /** A blow: how fast it throws the body up, its nose down and its driver's side up. */
  kick(vy, vp, vr) { this.vy += vy; this.vp = lim(this.vp + vp * 1.5 / this.Z[0], -2, 2); this.vr = lim(this.vr + vr * 0.8 / this.X[0], -2, 2); }   // (a long car turns more slowly for the same blow)
  /** `rel`: how much higher the ground is under each wheel than the plane (y, p, r) the car stands on (a kerb). aLong, aLat: how hard it is pulled forwards, and towards the driver's side. */
  step(dt, y, p, r, rel, aLong = 0, aLat = 0) {
    if (!this.on || Math.abs(y - this.y) > 6) this.reset(y, p, r);
    if (!(dt > 0)) return this;
    dt = Math.min(dt, 0.06);
    const { X, Z, H, w, z, sag } = this, n = Math.ceil(dt / STEP), h = dt / n, k = w * w, c = 2 * z * w, V = this.V ??= [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) { const to = y - p * Z[i] + r * X[i] + rel[i], up = lim((to - H[i]) / dt, -9, 3.2); V[i] = up; }   // (a kerb is climbed by a round tyre, not in no time)
    const tp = -this.kp * lim(aLong, -11, 11), tr = this.kr * lim(aLat, -12, 12); let touch = 0;
    for (let s = 0; s < n; s++) {
      let F = 0, P = 0, R = 0; touch = 0;
      for (let i = 0; i < 4; i++) {
        H[i] += V[i] * h;
        const at = this.y - this.p * Z[i] + this.r * X[i], va = this.vy - this.vp * Z[i] + this.vr * X[i], press = sag + H[i] - at;
        if (press <= 0) continue;                                    // hanging free
        touch++;
        let f = k * press + c * (V[i] - va); const over = press - sag - this.bump; if (over > 0) f += V[i] > va ? 7 * k * over + 3 * c * (V[i] - va) : 1.5 * k * over;   // (the rubber stops take a blow and give little of it back)
       
        if (f > MOST) f = MOST;
        if (f > 0) { F += f; P -= f * Z[i]; R += f * X[i]; }
      }
      this.vy = lim(this.vy + (F / 4 - G) * h, -20, 9);
      this.vp += (P / (4 * Z[0] * Z[0] * 0.9) + (touch ? tp : 0) - (touch ? 0 : 0.2 * this.vp)) * h; this.vr += (R / (4 * X[0] * X[0] * 0.75) + (touch ? tr : 0)) * h;
      this.y += this.vy * h; if (this.y < y - 0.2) { this.y = y - 0.2; if (this.vy < 0) this.vy *= 0.2; } this.p += this.vp * h; this.r += this.vr * h;
      if (!touch) this.fell = Math.min(this.fell, this.vy - (V[0] + V[1] + V[2] + V[3]) / 4);
      else if (this.fell < -1.2) { this.landed = Math.max(this.landed, -this.fell); this.fell = 0; }
    }
    if (Math.abs(this.p - p) > 0.2) { this.p = p + lim(this.p - p, -0.2, 0.2); this.vp *= 0.3; }   // (as far as it tips)
    if (Math.abs(this.r - r) > 0.2) { this.r = r + lim(this.r - r, -0.2, 0.2); this.vr *= 0.3; }
    this.air = 1 - touch / 4;
    this.dy = this.y - y; this.dp = this.p - p; this.dr = this.r - r;
    for (let i = 0; i < 4; i++) { const plane = y - p * Z[i] + r * X[i], body = this.y - this.p * Z[i] + this.r * X[i]; this.wheel[i] = Math.max(H[i], body - this.droop) - plane; }
    return this;
  }
  /** Come to rest (to a hair) on even ground? Then exactly so: a car that stands as it was built is drawn far more cheaply (carfuse.js). */
  settle(rel) {
    if (Math.abs(this.vy) + Math.abs(this.vp) + Math.abs(this.vr) > 0.004 || Math.abs(this.dy) + Math.abs(this.dp) + Math.abs(this.dr) > 0.004) return false;
    for (let i = 0; i < 4; i++) if (Math.abs(rel[i]) > 0.002) return false;
    this.dy = this.dp = this.dr = 0; return true;
  }
}
