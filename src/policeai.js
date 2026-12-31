// The minds of the police officers on foot, and what they share. officers.js spawns, moves, draws and shoots them; this decides. Every number: policeconfig.js.
// Soldiers never come here.
//
// The warning: when an officer first makes him out he shouts, and holds his gun on him. From then on, for all of them:
//
//   warn ──(he stands still, his gun down)──► cover: they close in with their guns on him and arrest him
//     └──(he fires, aims at one of them or runs)──► fight ──(he stops and puts his gun away)──► cover
//
// `fight` says why they shoot (or null). It ends when he gives himself up, when a star goes, and, if all he did was run, when they lose him: whoever finds
// him again shouts again.
import * as CFG from './policeconfig.js';
import { ARREST } from './wantedconfig.js';
import { angleWrap, dist } from './util.js';
import { ground } from './ground.js';

export class PoliceAI {
  constructor(g, officers) {
    this.g = g; this.officers = officers; this.cfg = CFG; this.round = 1; this.shoutT = 0; this.wired = false;
    this.calm();
  }
  /** A clean sheet between them and him: the next officer who makes him out shouts. */
  calm() { this.fight = null; this.told = -1; this.runT = 0; this.stopped = false; this.quietT = 0; this.covering = 0; this.round++; for (const o of this.officers.list) o.warnT = 0; }
  wire() {
    this.wired = true; const W = this.g.wanted;
    W.on('reset', () => { this.calm(); this.shoutT = 0; });
    W.on('level', (e) => { if (e.to < e.from) this.calm(); });
    W.on('state', (e) => { if (e.to === 'search') { const fight = this.fight; this.calm(); if (fight !== 'ran') this.fight = fight; } });   // (they have lost him. A man who has shot at them is not asked twice)
    W.on('crime', (e) => { if (e.how !== 'witness' && CFG.PROVOKES.has(e.type)) this.provoke(e.type); });
  }

  /** He has given them reason to shoot: `why` is 'shot', 'aimed', 'ran' or a crime. */
  provoke(why) {
    if (this.fight && this.fight !== 'ran') return;
    if (!this.fight) { const [a, b] = CFG.WARNING.react; for (const o of this.officers.list) if (!o.soldier) { o.warnT = 0; o.fireT = a + Math.random() * (b - a); } this.g.aiw?.note(`police: he ${why === 'ran' || why === 'aimed' ? why : `did this: ${why}`}`); }
    this.fight = why; this.quietT = 0;
  }
  /** He has fired a gun at (x, z). */
  shot(x, z) { const W = this.g.wanted; if (W.level && W.nearestTo(x, z) < CFG.WARNING.hear) this.provoke('shot'); }

  /** Once a frame, before the officers: what he is doing, as anybody who has him in view can see it. */
  begin(dt, P) {
    if (!this.wired) this.wire();
    const g = this.g, W = g.wanted, S = CFG.WARNING, p = g.player, C = g.combat, car = p.inCar, up = P.y !== undefined;   // (up: he flies a helicopter)
    this.shoutT -= dt; this.covering = 0;
    this.gunUp = car ? !!C.driveBy : !up && C.armed && p.aiming;                                        // raised, not only in his hand
    this.still = up ? P.y < ground.y(P.x, P.z) + 1.5 && P.speed < ARREST.speed : P.speed < (car ? ARREST.speed : ARREST.walk);
    const running = up ? !this.still : P.speed > (car ? S.driveOff : S.run), seen = W.seeing > 0;
    if (!W.level) return;
    if (this.told >= 0) {
      this.told += dt;
      if (this.still) this.stopped = true;
      this.runT = running && seen ? this.runT + dt : 0;
      if (this.runT > (this.stopped ? S.bolt : S.runGrace)) this.provoke('ran');
    }
    if (this.fight) { // does he give himself up? If all he did was run, stopping with his gun down will do; otherwise it has to be put away
      const gun = this.fight === 'ran' ? this.gunUp : W.gunOut, still = this.still && !(car && car.throttle > 0.1);
      this.quietT = seen && still && !gun ? this.quietT + dt : 0;
      if (this.quietT > S.giveUp) { this.calm(); this.told = 0; this.stopped = true; for (const o of this.officers.list) o.warned = this.round; if (W.lethal) this.shout('¡NO SE MUEVA!', 'They hold their fire: stay where you are'); }
    }
  }
  /** Once a frame, after them. */
  end() { this.g.wanted.yielding = !!this.g.wanted.level && this.told >= 0 && !this.fight && this.still && !this.gunUp && this.covering > 0; }

  /** Is he pointing his gun at `o`, `d` metres off? */
  aimsAt(o, d, P) {
    const S = CFG.WARNING; if (!this.gunUp || d > S.aimRange) return false;
    return Math.abs(angleWrap(Math.atan2(o.x - P.x, o.z - P.z) - this.g.rig.yaw)) < Math.max(S.cone, Math.atan2(S.body, d));
  }

  /**
   * What officer `o` makes of him this frame. `sure`: he has him in view and knows him. Returns
   *   'warn'    he has just made him out: he stands with his gun on him    'cover'   warned: his gun on him, he comes up to arrest him
   *   null      nothing to do with a warning (not sure of him, too far off, a fight, or they only want to arrest him anyway)
   */
  warning(o, d, sure, P, dt) {
    const S = CFG.WARNING, W = this.g.wanted;
    if (o.guard) { o.guard = false; o.warned = this.round; if (this.told < 0) this.told = 0; }   // (a bank guard has told him already: bank.js)
    if (!S.on) { this.fight ??= 'no warning'; return null; }
    if (!sure) { o.warnT = 0; o.aimedT = 0; return null; }
    o.aimedT = this.aimsAt(o, d, P) ? (o.aimedT || 0) + dt : 0;
    if (!this.fight && o.warned !== this.round && d < S.range) {
      o.warned = this.round; o.warnT = S.aim; o.aimT = 0;
      if (this.told < 0) { this.told = 0; this.runT = 0; this.stopped = this.still; }
      const car = this.g.player.inCar;
      if (car) this.shout('¡PARE EL CARRO!', 'Stop the car'); else if (W.gunOut) this.shout('¡ALTO! ¡BAJE EL ARMA!', 'Stand still and lower the gun'); else this.shout('¡ALTO, POLICÍA!', 'Stand still');
    }
    if (o.aimedT > S.aimHold) this.provoke('aimed');
    if (this.fight || o.warned !== this.round) { o.warnT = 0; return null; }
    this.covering++;
    if (o.warnT > 0) { o.warnT -= dt; return 'warn'; }
    return W.lethal ? 'cover' : null;
  }
  shout(es, en) { if (this.shoutT > 0) return; this.shoutT = CFG.WARNING.again; this.g.hud.toast(es, en, true, true); this.g.aiw?.note('police: shout'); }

  /** One word on officer `o`, for the overlay (ai/debug.js). */
  say(o) { return o.soldier ? 'soldier' : o.warnT > 0 ? `warn ${o.warnT.toFixed(1)}` : o.stance || (this.fight && this.officers.alert && o.sees ? 'fight' : o.mode); }
}
