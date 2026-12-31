// The wanted level: the one place that knows how many stars the player has, why, and what the police know. Everybody else asks.
//
//   clear ──(a crime the police learn of)──► pursuit ◄──(somebody makes him out)── search ──(its clock runs out)──► one star less ... ► clear
//                                               └──(out of everybody's sight for `lose` seconds)──►┘
//
// Going up: crime() is told what the player did. It counts only once the police know: a unit that has him in view (or hears it) knows at once; a bystander
//   has to phone it in first, and can be stopped; what nobody noticed does not count. Known crimes add points, and points (STAR_AT) earn stars.
// Going down: never in a chase. Only the clock of a search takes a star away, and a star that is gone is not given back without a new crime.
// What they know (`known`) is where he was last seen or reported, which way he was going and in which car. Units act on that, never on where he really is.
//
// Units report what they see during a frame (look, arrestBy); update() turns that into the state once, at the end of it, so the order in which cars,
// officers and helicopters are updated makes no difference. No drawing and no sound here: wantedhud.js listens (on).
import { clamp, dist } from './util.js';
import { lineOfSight } from './world.js';
import { STAR_AT, MAX_STARS, STAR_HOLD, CRIMES, RESPONSE, SEARCH, SIGHT, ARREST, TRAFFIC, FOOT_SPEED } from './wantedconfig.js';

/** The stars that so many points earn. */
export const starsFor = (points) => { let n = 0; for (let i = 1; i <= MAX_STARS; i++) if (points >= STAR_AT[i]) n = i; return n; };

export class Wanted {
  constructor(g) { this.g = g; this.listeners = {}; this.time = 0; this.alert = false; this.hot = false; this.clean(); }

  clean() {
    this.level = 0; this.points = 0; this.state = 'clear'; this.violent = false; this.raisedAt = -99;
    this.known = { x: 0, z: 0, vx: 0, vz: 0, car: null, age: 99 };
    this.clock = 0; this.clockMax = 1; this.searchT = 0; this.arrived = true; this.swapped = false; this.tips = 0; this.tipT = 0; this.tipN = 0;
    this.calls = [];                       // what bystanders are phoning in, and officers who will be missed
    this.counted = new WeakMap(); this.last = {};
    this.seeing = 0; this.watching = 0; this.nearest = Infinity;   // of the last whole frame: units sure of him, units with him in view, how near the nearest is
    this.saw = 0; this.watch = 0; this.near = Infinity;            // the same, being gathered in this frame
    this.holding = false; this.yielding = false; this.holdT = 0; this.arrested = false; this.resistT = 0; this.driveT = 0;
  }
  /** A clean sheet (a new game, a mission, an arrest, the hospital). */
  reset(reason = 'reset') {
    const was = this.level; this.clean(); this.alert = false; this.hot = false;
    if (was) this.emit('level', { from: was, to: 0, reason });
    this.emit('reset', { reason });
  }

  on(type, fn) { (this.listeners[type] ??= []).push(fn); }
  emit(type, e) { for (const fn of this.listeners[type] || []) fn(e); }

  /** The city's answer at this level (wantedconfig.js). */
  get response() { return RESPONSE[this.level]; }
  /** May they shoot? From three stars always, at two if he has used violence. Otherwise they want him in a cell. */
  get lethal() { return this.level >= 3 || (this.level === 2 && this.violent); }
  /** Have they got him in sight, or had a moment ago? */
  get contact() { return this.state === 'pursuit' && this.known.age < 1; }
  /** Worth sending men on foot: he is not in a car that would leave them behind. */
  get onFoot() { return !this.known.car || Math.hypot(this.known.vx, this.known.vz) < FOOT_SPEED; }
  /** How far from `known` they look (m): it widens as the search goes on. */
  get radius() { const [a, b] = this.response.radius; return a + (b - a) * clamp(this.searchT / (this.response.search || 1), 0, 1); }
  /** The difficulty setting: how sharp everybody's eyes are. */
  get sharp() { return this.g.settings?.suspicionK ?? 1; }
  /** A gun that can be seen: in his hand on foot, or out of the car's window. */
  get gunOut() { const g = this.g; return !!g.combat.armed && (!g.player.inCar || !!g.combat.driveBy); }

  // ---------------------------------------------------------------- crimes
  /**
   * The player has done `type` (CRIMES) at (x, z), to `victim` (whoever or whatever it was done to: a crime against the same one is counted once).
   * `told`: the police know whatever happens (their own man lives to tell, a mission's alarm).
   * Returns 'known', 'called' (a bystander is phoning), 'missed' (they will find out), 'unseen', or null if it was counted already.
   */
  crime(type, { x, z, victim = null, told = false } = {}) {
    const g = this.g, c = CRIMES[type], P = g.playerPos(); x ??= P.x; z ??= P.z;
    if (g.dying && !g.dying.thrown) return null;                    // a dead man commits no crimes
    let had = null;
    if (c.once && victim) {
      const life = victim.life ?? 0; had = this.counted.get(victim);
      if (!had || had.life !== life) this.counted.set(victim, (had = { life, types: new Set() }));   // (a pedestrian is used again for somebody else: ai.js)
      if (had.types.has(type)) return null;
      had.types.add(type);
    } else if (c.every) {
      if (this.time - (this.last[type] ?? -99) < c.every) return null;
      this.last[type] = this.time;
    }
    const seen = told || (this.watching > 0 && dist(x, z, P.x, P.z) < c.see);
    if (seen || (c.hear && this.nearestTo(x, z) < c.hear)) { this.register(type, x, z, seen ? 'police' : 'noise'); return 'known'; }
    if (c.call) {
      const who = this.bystanders(x, z, c.see, c.hear, victim);
      if (who.length) { this.phone(type, x, z, who, c.call / this.sharp); return 'called'; }
    }
    if (c.missed) { this.calls.push({ x, z, t: c.missed, who: null, types: [type] }); return 'missed'; }
    if (had) had.types.delete(type); else delete this.last[type];   // (nobody noticed: the next time is judged afresh)
    return 'unseen';
  }

  /** Distance from (x, z) to the nearest policeman or soldier still able to report. */
  nearestTo(x, z) {
    let d = Infinity;
    for (const u of this.g.police.cops) if (u.car.health > 0) d = Math.min(d, dist(u.car.x, u.car.z, x, z));
    for (const o of this.g.combat.officers.list) if (o.mode !== 'down') d = Math.min(d, dist(o.x, o.z, x, z));
    return d;
  }
  /** Up to four people on their feet who saw it, or heard it. */
  bystanders(x, z, see, hear, victim) {
    const out = [];
    for (const p of this.g.peds.list) {
      if (!p.b || p.down || p === victim) continue;
      const d = dist(p.x, p.z, x, z);
      if (d < (hear || 0) * 0.5 || (d < see && lineOfSight(this.g.grid, p.x, p.z, x, z))) { out.push({ p, life: p.life ?? 0 }); if (out.length >= 4) break; }
    }
    return out;
  }
  /** Somebody goes to a telephone. What is done nearby while a call is being made goes into the same call. */
  phone(type, x, z, who, t) {
    const open = this.calls.find((c) => c.who && !c.tip && dist(c.x, c.z, x, z) < 60), car = this.g.player.inCar || null;
    if (open) {
      open.types.push(type); Object.assign(open, { x, z, car, t: Math.min(open.t, t) });
      for (const w of who) if (!open.who.some((o) => o.p === w.p)) open.who.push(w);
      return;
    }
    const call = { x, z, t, who, types: [type], car };
    this.calls.push(call); this.emit('call', { call, label: CRIMES[type].label });
  }

  /** The police know of it now. `how`: 'police' (they have him in view), 'noise' or 'witness' (they know where it was done, not where he is). */
  register(type, x, z, how) {
    const c = CRIMES[type];
    // a kind of crime takes the points no further than its cap, but never takes any away
    const top = c.cap >= MAX_STARS ? Infinity : STAR_AT[c.cap + 1] - 1;
    this.points = Math.max(this.points, Math.min(this.points + c.points, top), STAR_AT[c.min || 0]);
    if (c.violent) this.violent = true;
    if (how === 'police') this.sighting();
    else if (!(this.state === 'pursuit' && this.known.age < this.response.lose)) this.lookAround(x, z);
    this.raise(c.min || 0, c.label);
    this.climb(c.label);
    this.emit('crime', { type, label: c.label, how, points: this.points, level: this.level });
  }
  /** The points have earned more stars: the first three at once, the last two in their time (STAR_HOLD). */
  climb(reason) {
    const want = starsFor(this.points);
    while (this.level < want && this.time - this.raisedAt >= STAR_HOLD[this.level + 1]) this.raise(this.level + 1, reason);
  }
  raise(to, reason) {
    const from = this.level; if (to <= from) return;
    this.level = Math.min(MAX_STARS, to); this.raisedAt = this.time;
    if (this.state === 'search') this.wind();
    this.emit('level', { from, to: this.level, reason });
  }

  // ---------------------------------------------------------------- what the units see
  /**
   * One unit's eyes. `u` keeps { sees, aware, lookT } between frames; `kind` is one of SIGHT; `heading` null looks all round; `y` its height, for one that flies.
   * Returns whether it has him in view now. A sighting becomes certain with time (u.aware 0..1): at once beside him, slowly from afar, slower still if he
   * sits in a car nobody has connected with him.
   */
  look(u, kind, x, z, heading, P, dt, y = null) {
    const g = this.g, S = SIGHT[kind], p = g.player, d = dist(x, z, P.x, P.z);
    this.near = Math.min(this.near, d);
    if ((u.lookT = (u.lookT ?? Math.random() * SIGHT.every) - dt) <= 0) {
      u.lookT = Math.max(0, u.lookT + SIGHT.every);
      let range = this.level ? S.range : S.calm;
      u.strange = !!this.level && !!p.inCar && p.inCar !== this.known.car && this.state !== 'pursuit';
      if (P.y !== undefined) range *= SIGHT.pilot; else if (u.strange) range *= SIGHT.unknownRange; else if (!p.inCar && p.crouching) range *= SIGHT.crouch;
      u.range = range;
      const facing = heading === null || d < S.near || ((P.x - x) * Math.sin(heading) + (P.z - z) * Math.cos(heading)) / (d || 1) > S.cos;
      u.sees = d < range && facing && (y === null && P.y === undefined ? lineOfSight(g.grid, x, z, P.x, P.z) : g.sightLine(x, y, z, P));
    }
    if (g.hidden) u.sees = false;
    if (!u.sees) { u.aware = Math.max(0, (u.aware || 0) - dt / SIGHT.fade); return false; }
    this.watch++;
    const far = clamp(d / (u.range || S.range), 0, 1);
    let need;
    if (this.state === 'pursuit') need = SIGHT.keep;
    else if (this.level) need = (SIGHT.notice[0] + (SIGHT.notice[1] - SIGHT.notice[0]) * far) * (u.strange ? SIGHT.unknownCar : 1);
    else if (this.alert || this.hot) need = (this.alert ? SIGHT.alert : SIGHT.hot) * (0.5 + far);
    else { u.aware = 0; return true; }                              // (just a man in the street)
    u.aware = Math.min(1, (u.aware || 0) + (dt * this.sharp) / need);
    if (u.aware >= 1) { if (this.level) this.saw++; else { u.aware = 0; this.crime('recognised', { told: true }); } }
    return true;
  }
  /** A unit has got to where they are looking. */
  arrive(x, z) { if (!this.arrived && dist(x, z, this.known.x, this.known.z) < SEARCH.arrive) this.arrived = true; }
  /** A unit `d` metres off, with an arm `reach` long, has him in view and wants to put him in a cell: it takes a moment of him standing still. (`yielding`: warned, he stands still with his gun down, and an officer has him covered, policeai.js. Then even those who may shoot arrest him.) */
  arrestBy(u, d, reach, P) { if (this.level && (!this.lethal || (this.yielding && !u.soldier)) && u.sees && u.aware >= 1 && d < reach && P.speed < (this.g.player.inCar ? ARREST.speed : ARREST.walk)) this.holding = true; }

  /** They have him: the chase is on (again), and what they know is up to date. */
  sighting() {
    const P = this.g.playerPos(), K = this.known, was = this.state;
    K.x = P.x; K.z = P.z; K.vx = Math.sin(P.heading) * (P.vF || 0); K.vz = Math.cos(P.heading) * (P.vF || 0); K.age = 0; K.car = this.g.player.inCar || null;
    this.clock = 0; this.searchT = 0; this.swapped = false; this.arrived = true; this.tips = 0;
    if (was !== 'pursuit') { this.state = 'pursuit'; this.emit('state', { from: was, to: 'pursuit' }); }
  }
  /** From now on they search round (x, z). The clock waits until somebody is there. */
  lookAround(x, z) {
    const K = this.known, was = this.state;
    K.x = x; K.z = z; K.vx = K.vz = 0; K.age = Math.max(K.age, 1); this.searchT = 0; this.swapped = false; this.wind();
    this.arrived = this.nearestTo(x, z) < SEARCH.arrive;
    if (was !== 'search') { this.state = 'search'; this.emit('state', { from: was, to: 'search' }); }
  }
  /** Wind the clock up for the star they are on. */
  wind() { this.clock = this.clockMax = this.response.search; }

  // ---------------------------------------------------------------- cars
  /** Would getting into `car` make a difference to the police? */
  swapping(car) { return this.level > 0 && car !== this.known.car; }
  /** He is in another car. If they saw it they know the new one; if not, they are looking for the wrong car. */
  swap(car) {
    if (!this.level || car === this.known.car) return;
    if (this.seeing || this.contact) { this.known.car = car; this.emit('swap', { seen: true }); return; }
    if (this.state === 'search' && !this.swapped) { this.swapped = true; this.clock *= SEARCH.swapCut; }
    this.emit('swap', { seen: false });
  }

  /** main.js tells how he drives: only the police mind, and only if they watch it for a while. */
  driving(dt, { speed = 0, walk = false, slip = 0 } = {}) {
    const bad = this.watching > 0 && (speed > TRAFFIC.speed || (walk && speed > TRAFFIC.walk) || (slip > TRAFFIC.slip && speed > 8));
    this.driveT = Math.max(0, this.driveT + (bad ? dt * this.sharp : -dt * 0.7));
    if (this.driveT > TRAFFIC.time) { this.driveT = 0; this.crime('reckless'); }
  }

  // ---------------------------------------------------------------- once a frame, after every unit has looked
  update(dt) {
    const g = this.g, K = this.known;
    this.time += dt;
    this.seeing = this.saw; this.watching = this.watch; this.nearest = this.near; this.saw = 0; this.watch = 0; this.near = Infinity;
    this.phoneCalls(dt);
    if (this.level) {
      if (this.seeing) this.sighting();
      else {
        K.age += dt;
        if (this.state === 'pursuit') {
          if (K.age < 1.5) { K.x += K.vx * dt; K.z += K.vz * dt; }  // (they saw which way he was going: a guess, not a look)
          if (g.hidden || K.age > this.response.lose) this.lookAround(K.x, K.z);
        }
      }
      if (this.state === 'pursuit') this.climb('IT GOES ON'); else this.search(dt);
    }
    // the arrest: somebody has stood over him long enough. A gun in his hand puts an end to talking, unless he was told to lower it and did
    const gun = this.gunOut && !this.yielding;
    this.holdT = this.level && this.holding && !gun && !g.dying ? this.holdT + dt : 0; this.holding = false;
    this.arrested = this.holdT > ARREST.time;
    this.resistT = this.level && !this.lethal && gun && this.seeing && this.nearest < 25 ? this.resistT + dt : 0;
    if (this.resistT > ARREST.resist) { this.resistT = 0; this.crime('resisting', { told: true }); }
  }

  search(dt) {
    const g = this.g, P = g.playerPos(), K = this.known;
    this.searchT += dt;
    if (!this.arrived) { // (on their way: the clock waits, but not for ever)
      if (this.searchT < SEARCH.arriveMax && !g.hidden) return;
      this.arrived = true;
    }
    if (this.watching) return;                                      // (somebody is looking at him and making up his mind)
    const away = dist(P.x, P.z, K.x, K.z) > this.radius + 30;
    this.clock -= dt * (g.hidden ? SEARCH.hideRate : away ? SEARCH.farRate : 1);
    if (!g.hidden) this.spotters(P, dt);
    if (this.clock > 0) return;
    const from = this.level, to = SEARCH.stepDown ? from - 1 : 0;
    if (to) {
      this.level = to; this.points = STAR_AT[to]; this.searchT = 0; if (to < 2) this.violent = false;
      this.wind(); this.emit('level', { from, to, reason: 'SEARCH SCALED DOWN' });
    } else {
      this.clean();                                                 // (calls still being made are dropped with the case)
      this.emit('state', { from: 'search', to: 'clear' }); this.emit('level', { from, to, reason: 'ESCAPED' });
    }
  }

  /** From three stars people know his face: one who has him in view for a few seconds during a search phones it in. Only so often, or a search would never end. */
  spotters(P, dt) {
    if (this.tips >= this.response.tips || (this.tipT -= dt) > 0 || this.calls.some((c) => c.tip)) return;
    this.tipT = 0.5;
    const who = this.g.player.crouching ? [] : this.bystanders(P.x, P.z, SEARCH.tipRange, 0, null);
    this.tipN = who.length ? this.tipN + 0.5 : 0;
    if (this.tipN < SEARCH.tipLook) return;
    this.tipN = 0; this.tips++;
    const call = { x: P.x, z: P.z, t: SEARCH.tipCall, who, types: [], tip: true, car: this.g.player.inCar || null };
    this.calls.push(call); this.emit('call', { call, label: 'SOMEBODY RECOGNISED YOU' });
  }

  phoneCalls(dt) {
    if (!this.calls.length) return;
    const list = this.calls, done = []; this.calls = [];
    for (const c of list) {
      if (c.who) { // a witness who is knocked down does not finish the call; one who has got out of the way (his figure is another man by now) does
        c.who = c.who.filter((w) => w.away || (w.p.life ?? 0) !== w.life || !w.p.down);
        for (const w of c.who) if ((w.p.life ?? 0) !== w.life) w.away = true;
        if (!c.who.length) { this.emit('silenced', { call: c }); continue; }
      }
      if ((c.t -= dt) <= 0) done.push(c); else this.calls.push(c);
    }
    for (const c of done) {
      if (c.tip) {
        if (this.state !== 'search') continue;
        const left = Math.min(this.clockMax, this.clock + SEARCH.tipBack), max = this.clockMax;
        this.lookAround(c.x, c.z); this.clock = left; this.clockMax = max; this.known.car = c.car;
        this.emit('tip', { call: c }); continue;
      }
      if (this.state !== 'pursuit') this.known.car = c.car || null; // (they describe the car he was in)
      for (const t of c.types) this.register(t, c.x, c.z, 'witness');
    }
  }
}
