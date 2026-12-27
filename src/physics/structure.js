// What a car body is made of, as far as a crash is concerned (Vehicle Damage Manager, the numbers). No three.js in here: tests/crash.test.mjs.
//
// The body's outline is cut into strips, about 25 cm wide across the nose and the tail and 38 cm along the flanks. Each strip is a crushable member with the law
// accident investigators use (Campbell's, the "A and B" of the CRASH3 program): to go on crushing it at a depth of C metres takes, per metre of its width,
//     p(C) = A + B·C   (N/m),   and beyond Cs, where the engine, the axle or the floor is reached,   + S·(C − Cs)
// so the energy one metre of width has taken by then is  A·C + B·C²/2 + S·(C − Cs)²/2.  Below p(C) the strip is a stiff spring (KE) and comes back; above it, it is
// crushed for good. That is the whole of the damage model: how deep, where and how much of the speed is left all follow from it, and since C stays on the
// car the next blow starts from the crushed metal, which is harder to crush further.
//
// The car's own frame: +z the nose, +x the driver's side (left). `u` runs along a face (x across the ends, z along the flanks); `d` is depth into the car from
// the flat plane of that face. The corners of the outline are rounded: r0 is how far back the metal starts in each strip.
export const FRONT = 0, REAR = 1, LEFT = 2, RIGHT = 3, ROOF = 4;
export const FACES = ['front', 'rear', 'left', 'right', 'roof'];

// [A N/m, B N/m², Cs m, S N/m²]. Hard to bend, on purpose: these cars sit on a frame of box girders, and a body that folds up at every knock looks like tin foil. Up to A the metal only springs (ke) and
// comes back: a full-size car can meet a wall at some 6 m/s (22 km/h) and have nothing but its paint to show for it. Past that it gives by centimetres: about 4 at 40 km/h, 10 at 60, 20 at 95.
const BUILDS = {
  full:    { front: [6.0e5, 8.0e6, 0.3, 1.2e7], rear: [5.6e5, 7.0e6, 0.3, 1.0e7], side: [4.2e5, 1.2e7, 0.13, 3e7], ke: 1.2e7, roof: 2.4 },
  open:    { front: [5.8e5, 7.6e6, 0.3, 1.2e7], rear: [5.4e5, 6.6e6, 0.3, 1.0e7], side: [3.8e5, 1.1e7, 0.13, 3e7], ke: 1.15e7, roof: 0.9 },
  compact: { front: [3.6e5, 5.6e6, 0.26, 1e7], rear: [3.6e5, 5.0e6, 0.26, 9e6], side: [2.6e5, 8.0e6, 0.12, 2e7], ke: 8e6, roof: 2 },
  truck:   { front: [9.0e5, 1.3e7, 0.26, 2e7], rear: [8.6e5, 1.2e7, 0.28, 2e7], side: [6.5e5, 1.7e7, 0.12, 4e7], ke: 1.8e7, roof: 1.8 },
  bus:     { front: [1.1e6, 1.4e7, 0.3, 2e7], rear: [1.1e6, 1.4e7, 0.3, 2e7], side: [7.0e5, 1.4e7, 0.16, 3e7], ke: 2.2e7, roof: 2.4 },
  bike:    { front: [6e4, 8e5, 0.2, 3e6], rear: [6e4, 8e5, 0.2, 3e6], side: [3e4, 9e5, 0.1, 3e6], ke: 2e6, roof: 1 },
  tank:    { front: [2e7, 2e8, 9, 0], rear: [2e7, 2e8, 9, 0], side: [2e7, 2e8, 9, 0], ke: 6e7, roof: 50 },
};
const BUILT = { compact: 'compact', soviet: 'compact', cabrio: 'open', taxi: 'open', jeep: 'truck', truck: 'truck', armytruck: 'truck', pickup: 'full', bus: 'bus', chopper: 'bike', roadster: 'bike', tank: 'tank' };
export const buildOf = (model) => BUILDS[BUILT[model] || 'full'];

/** How far each strip may give before the car is folded in half: past this it is as hard as a wall. */
const MOST = { front: 0.4, rear: 0.42, side: 0.19 };
const HARD = 1e8;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** One face of the outline: its strips and how deep each has been crushed. */
class Face {
  constructor(id, spec, law) {
    const end = id < 2, len = end ? spec.wid : spec.len, half = end ? spec.len / 2 : spec.wid / 2, bike = !!spec.bike;
    this.id = id; this.end = end; this.H = half; this.half = len / 2;
    this.n = Math.max(end ? (bike ? 2 : 6) : 5, Math.round(len / (end ? 0.25 : 0.38))); this.w = len / this.n;
    this.u = Float64Array.from({ length: this.n }, (_, i) => -len / 2 + (i + 0.5) * this.w);
    const R = Math.min(bike ? 0.3 : 0.55, spec.wid * 0.4);
    this.r0 = Float64Array.from(this.u, (u) => { const e = Math.max(0, Math.abs(u) - (len / 2 - R)); return R - Math.sqrt(R * R - e * e); });
    this.C = new Float64Array(this.n); this.rub = new Float64Array(this.n); this.rubbed = 0;   // (how deep each strip is crushed, m; how much of its paint has been scraped off, 0..1)
    [this.A, this.B, this.Cs, this.S] = law; this.max = Math.min(end ? (id === FRONT ? MOST.front : MOST.rear) : MOST.side, half * (end ? 0.5 : 0.72));
    this.slope = end ? 0.3 : 0.14;       // the metal beside a dent is dragged in with it: at most this much shallower for each metre along the face
    this.J = 0;                          // all the work done on it, J: what bent the metal, and what it only took in its springs and its paint
    this.E = 0; this.weak = 1;           // J that went into bending it; how much of its strength is left (a car that has lost its bumper and its bonnet gives way sooner)
  }
  /** N/m: what it takes to go on crushing a strip that is C deep. */
  yield(C) { return (this.A + this.B * C + (C > this.Cs ? this.S * (C - this.Cs) : 0)) * this.weak + (C > this.max ? HARD * (C - this.max) : 0); }
  slopeAt(C) { return (this.B + (C > this.Cs ? this.S : 0)) * this.weak + (C > this.max ? HARD : 0); }
  /** J per metre of width taken by the time it is C deep. */
  energyAt(C) { const s = Math.max(0, C - this.Cs); return (this.A * C + (this.B * C * C) / 2 + (this.S * s * s) / 2) * this.weak; }
  /** The depth at which every strip has taken E joules between them. */
  depthFor(E) { const e = E / (this.half * 2); let a = 0, b = this.max; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (this.energyAt(m) < e) a = m; else b = m; } return (a + b) / 2; }
  column(u) { return clamp(Math.floor((u + this.half) / this.w), 0, this.n - 1); }
  /** Crush strip i to C; returns the energy that took (J). */
  crush(i, C) { const was = this.C[i]; if (C <= was) return 0; C = Math.min(C, this.max * 1.05); if (C <= was) return 0; const e = (this.energyAt(C) - this.energyAt(was)) * this.w; this.C[i] = C; this.E += e; return e; }
  /** Strip i has been struck with `J` joules, bent or not: the paint is scuffed there. True if that shows. */
  bruise(i, J) { return this.scrape(i, J * 0.55); }
  /** Strip i has been dragged along something, which took `J` joules: true if that shows. */
  scrape(i, J) { const was = this.rub[i]; this.rub[i] = Math.min(1, was + J / 9e3); if (this.rub[i] > this.rubbed) this.rubbed = this.rub[i]; return ((this.rub[i] * 8) | 0) !== ((was * 8) | 0); }
  /** Drag the neighbours of the dents in with them. */
  drape() { const { C, n } = this, s = this.slope * this.w; for (let i = 1; i < n; i++) if (C[i] < C[i - 1] - s) C[i] = C[i - 1] - s; for (let i = n - 2; i >= 0; i--) if (C[i] < C[i + 1] - s) C[i] = C[i + 1] - s; }
  /** Mean crush between u0 and u1. */
  mean(u0 = -Infinity, u1 = Infinity) { let s = 0, k = 0; for (let i = 0; i < this.n; i++) if (this.u[i] >= u0 && this.u[i] <= u1) { s += this.C[i]; k++; } return k ? s / k : 0; }
  peak(u0 = -Infinity, u1 = Infinity) { let m = 0; for (let i = 0; i < this.n; i++) if (this.u[i] >= u0 && this.u[i] <= u1 && this.C[i] > m) m = this.C[i]; return m; }
  at(u) { const x = clamp((u + this.half) / this.w - 0.5, 0, this.n - 1), i = Math.min(this.n - 2, x | 0), k = x - i; return this.C[i] + (this.C[i + 1] - this.C[i]) * k; }
}

/** The structure of one car. */
export class Structure {
  constructor(spec, model) {
    const b = buildOf(model); this.spec = spec; this.ke = b.ke; this.mass = spec.mass; this.rev = 0; this.seen = 0;
    this.faces = [new Face(FRONT, spec, b.front), new Face(REAR, spec, b.rear), new Face(LEFT, spec, b.side), new Face(RIGHT, spec, b.side)];
    // the roof is a grid of 3 x 4 patches (across, along the cabin) pushed down when it lands on them; [N per metre of drop] for a patch, from the pillars
    this.roof = new Float64Array(12); this.roofE = 0; this.roofK = (b.roof * spec.mass * 9.81 * 2.2) / 0.1;
    this.poly = []; this.polyRev = -1;
  }
  get E() { let e = this.roofE; for (const f of this.faces) e += f.E; return e; }
  /** The outline as it is now, crushed: [x, z] pairs, once round (nose, driver's side, tail, other side). */
  outline() {
    if (this.polyRev === this.rev) return this.poly;
    const [F, R, L, Q] = this.faces, P = this.poly; let k = 0; const put = (x, z) => { P[k++] = x; P[k++] = z; };
    const zF = F.H - Math.max(F.r0[0] + F.C[0], F.r0[F.n - 1] + F.C[F.n - 1]), zR = -R.H + Math.max(R.r0[0] + R.C[0], R.r0[R.n - 1] + R.C[R.n - 1]);
    for (let i = 0; i < F.n; i++) put(F.u[i], F.H - F.r0[i] - F.C[i]);
    for (let i = L.n - 1; i >= 0; i--) if (L.u[i] < zF && L.u[i] > zR) put(L.H - L.r0[i] - L.C[i], L.u[i]);
    for (let i = R.n - 1; i >= 0; i--) put(R.u[i], -R.H + R.r0[i] + R.C[i]);
    for (let i = 0; i < Q.n; i++) if (Q.u[i] < zF && Q.u[i] > zR) put(-Q.H + Q.r0[i] + Q.C[i], Q.u[i]);
    P.length = k; this.polyRev = this.rev; return P;
  }
  /** Something changed: bends, stages and the outline are worked out again from here. */
  touch() { this.rev++; }
  /** Pushed down `h` metres at (x, z) on the roof: which patch gives. Returns J. */
  crushRoof(ix, iz, h) { const i = iz * 3 + ix, was = this.roof[i]; if (h <= was) return 0; h = Math.min(h, 0.26); const e = Math.max(0, this.roofK * 0.1 * (h - was) + (this.roofK * (h * h - was * was)) / 2) / 3; this.roof[i] = h; this.roofE += e; this.rev++; return e; }
  reset() { for (const f of this.faces) { f.C.fill(0); f.rub.fill(0); f.rubbed = 0; f.E = f.J = 0; f.weak = 1; } this.roof.fill(0); this.roofE = 0; this.rev++; }
}

// ---------------------------------------------------------------- the 30 stages
// A stage is how much a part of the car has been through, all its blows together, as the speed (m/s) into a solid wall that would have taken as much energy out of the car.
// The energies add up, so the stages of the four sides, of one component, and of the car as a whole are all read off the same scale and can be combined freely.
export const STAGE_V = [0, 1.3, 1.9, 2.5, 3.1, 3.8, 4.5, 5.2, 5.9, 6.6, 7.3, 8.0, 8.7, 9.4, 10.2, 11.0, 11.8, 12.6, 13.5, 14.4, 15.3, 16.3, 17.3, 18.4, 19.5, 20.7, 22.0, 23.4, 24.9, 26.5, 28.2];
/** 0 (as new) .. 30, with fractions, for an equivalent speed v. */
export function stageOf(v) {
  if (v < STAGE_V[1]) return Math.max(0, v / STAGE_V[1]); const n = STAGE_V.length - 1; if (v >= STAGE_V[n]) return n;
  let i = 1; while (v >= STAGE_V[i + 1]) i++; return i + (v - STAGE_V[i]) / (STAGE_V[i + 1] - STAGE_V[i]);
}
export const speedOf = (stage) => { const s = clamp(stage, 0, 30), i = Math.min(29, s | 0); return STAGE_V[i] + (STAGE_V[i + 1] - STAGE_V[i]) * (s - i); };
export const equivalent = (E, mass) => Math.sqrt((2 * Math.max(0, E)) / mass);
