// The driving debug overlay (F4, off by default): what the solver is doing under the player's car, from its telemetry (vehphys.js).
const deg = (r) => (r * 180) / Math.PI;
const bar = (x, w = 14) => { const n = Math.max(0, Math.min(w, Math.round(x * w))); return '█'.repeat(n) + '·'.repeat(w - n); };

export class DriveDebug {
  constructor() {
    this.on = false;
    const el = (this.el = document.createElement('pre'));
    el.id = 'drive-debug';
    Object.assign(el.style, {
      position: 'fixed', left: '12px', top: '50%', transform: 'translateY(-50%)', margin: 0, padding: '10px 12px', zIndex: 60, pointerEvents: 'none',
      font: '12px/1.35 ui-monospace, Consolas, monospace', color: '#efe6d4', background: 'rgba(14,12,10,0.78)', border: '1px solid rgba(240,192,90,0.45)',
      borderRadius: '6px', whiteSpace: 'pre', display: 'none', minWidth: '250px',
    });
    document.body.appendChild(el);
    this.t = 0;
  }
  toggle() { this.on = !this.on; this.el.style.display = this.on ? 'block' : 'none'; return this.on; }
  /** The nearest NPC-driven cars (traffic, patrols) as table rows: they run on the same solver as the player's. */
  npcs(cars, P, mine) {
    const near = [];
    for (const c of cars) { if (c === mine || !c.driver || c.driver === 'player' || !c.telemetry) continue; const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < 150) near.push([d, c]); }
    near.sort((a, b) => a[0] - b[0]);
    const rows = near.slice(0, 6).map(([d, c]) => { const T = c.telemetry, g = c.gear === -1 ? 'R' : c.gear;
      return `${c.spec.handling.padEnd(9)} ${String(Math.round(T.speedMs * 3.6)).padStart(3)} km/h g${g}  rear ${T.rearSlipAngle.toFixed(1).padStart(5)}°  ${T.surfaceType.slice(0, 5).padEnd(5)} ${Math.round(d)} m`; });
    return ['', `NPC CARS NEAR (same solver)   ${near.length} within 150 m`, ...(rows.length ? rows : ['  none'])];
  }
  /** Refresh from the car (about 15 times a second: it is text). cars and P (the player's position): the NPC table. */
  update(car, dt, cars = [], P = null) {
    if (!this.on) return;
    if ((this.t -= dt) > 0) return;
    this.t = 1 / 15;
    const npc = P ? this.npcs(cars, P, car) : [];
    if (!car) { this.el.textContent = ['DRIVE DEBUG  (F4)', '', 'not in a vehicle', ...npc].join('\n'); return; }
    const T = car.telemetry, d = car.d, h = car.h;
    const gear = car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : car.gear;
    const peakF = h.fTractionCurveMax.toFixed(2), slipPeak = h.fTractionCurveLateral.toFixed(1);
    this.el.textContent = [
      `DRIVE DEBUG  (F4)        ${car.spec.handling}`,
      ``,
      `speed     ${(T.speedMs * 3.6).toFixed(0).padStart(4)} km/h   gear ${gear}${T.isShifting ? ' (clutch)' : ''}${car.auto ? '' : '  manual'}`,
      `rpm       ${bar(T.rpmNormalized)} ${Math.round(car.rpm)}${car.limiter ? ' LIMIT' : ''}`,
      `slip F    ${T.frontSlipAngle.toFixed(1).padStart(6)}°   R ${T.rearSlipAngle.toFixed(1).padStart(6)}°   peak ${slipPeak}°`,
      `grip F    ${bar(T.frontGripUsed)} ${(T.frontGripUsed * 100).toFixed(0)}% of curve max`,
      `grip R    ${bar(T.rearGripUsed)} ${(T.rearGripUsed * 100).toFixed(0)}%   (max ${peakF} · min ${h.fTractionCurveMin.toFixed(2)})`,
      `load F/R  ${(T.frontLoad * 100).toFixed(0)} / ${(100 - T.frontLoad * 100).toFixed(0)}   L/R ${(T.leftLoad * 100).toFixed(0)} / ${(100 - T.leftLoad * 100).toFixed(0)}`,
      `accel     long ${(T.longAccel / 9.81).toFixed(2)} g   lat ${(T.latAccel / 9.81).toFixed(2)} g`,
      `body      pitch ${deg(T.pitchAngle).toFixed(1)}°   roll ${deg(T.rollAngle).toFixed(1)}°`,
      `susp      ${Array.from(T.suspensionCompression, (c) => c.toFixed(2)).join(' ')}`,
      `steer     ${T.steerAngleNormalized.toFixed(2)}  (${deg(car.steerAngle).toFixed(1)}° of ${h.fSteeringLock}°)`,
      `wheelspin ${T.wheelspin.toFixed(2)}${T.isDrifting ? '   DRIFT' : ''}${T.isHandbraking ? '   HANDBRAKE' : ''}`,
      `surface   ${T.surfaceType}  ×${T.surfaceGrip.toFixed(2)} grip`,
      `impact    ${Math.round(T.impactImpulse)} N·s   mass ${h.fMass} kg  Izz ${Math.round(d.Izz)}`,
    ].concat(npc).join('\n');
  }
}
