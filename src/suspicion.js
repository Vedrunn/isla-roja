// Suspicion replaces a wanted level: it rises when you are SEEN doing things, and fades when nobody is looking.
import { clamp } from './util.js';
import { store } from './prefs.js';

/** The difficulty setting: how fast suspicion grows. */
const K = () => ({ easy: 0.75, normal: 1, hard: 1.25 }[store.get('difficulty')] ?? 1);

export const TIERS = [
  { min: 0, es: 'CALM', en: 'nobody is looking' },
  { min: 25, es: 'NOTICED', en: 'people are watching' },
  { min: 50, es: 'SUSPICIOUS', en: 'police will tail you' },
  { min: 75, es: 'WANTED', en: 'police will stop you' },
  { min: 100, es: 'REPORTED', en: 'every patrol is coming' },
];

export class Suspicion {
  constructor() { this.reset(); }
  reset() { this.value = 0; this.floor = 0; this.hot = false; this.sinceSeen = 99; this.quietT = 99; this.rising = 0; }
  get tier() { let t = TIERS[0]; for (const x of TIERS) if (this.value >= x.min) t = x; return t; }

  /** Witness weight: alone in an alley ≈ 0.15, in front of a patrol ≥ 1. */
  static witness(pedsNear, copsSeeing) { return clamp(0.15 + Math.min(4, pedsNear) * 0.2 + copsSeeing, 0.15, 1.6); }

  bump(amount, wf) {
    const add = amount * wf * K(); this.value = clamp(this.value + add, this.floor, 100);
    this.quietT = 0; this.rising = 1; return add;
  }

  update(dt, c) {
    let gain = 0;
    const watchers = Math.min(4, c.pedsNear) * 0.25 + c.copsSeeing;
    if (c.inCar && c.speed > 22) gain += (c.copsSeeing ? 14 : 0) + (c.pedsNear >= 2 ? 2 : 0);
    if (c.inCar && c.onSidewalk && c.speed > 4) gain += 4 + watchers * 6;
    if (c.inCar && c.slip > 5 && c.speed > 8) gain += watchers * 5;
    if (this.hot && c.copsSeeing && c.nearestCop < 30) gain += 7;
    if (this.hot) gain *= 1.6;

    this.sinceSeen = c.copsSeeing ? 0 : this.sinceSeen + dt;
    if (gain > 0) { this.value += gain * K() * dt; this.quietT = 0; this.rising = 1; }
    else {
      this.quietT += dt;
      const wait = this.value >= 75 ? 8 : 3;
      if (this.sinceSeen > wait && this.quietT > 2) this.value -= (4 + (c.speed < 2 ? 4 : 0)) * dt;
    }
    this.rising = Math.max(0, this.rising - dt);
    this.value = clamp(this.value, this.floor, 100);
  }
}
