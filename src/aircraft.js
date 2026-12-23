// Aircraft the player can fly: the helicopters parked on the pads the world gives it (none at present: the airport and the military base are gone).
//   F beside one climbs in (the rotor spools up for about two seconds); W / S fly forward / back, A / D turn, SPACE climbs, CTRL (or Q) descends, F lands and gets out.
// It is a simple arcade flight: the helicopter holds its height when nothing is pressed, leans into its speed and turns, keeps above the ground and bounces off
// buildings (a hard knock hurts it; one that has had enough falls and burns like the police's). The camera is the car's chase camera, raised to the helicopter.
import * as THREE from 'three';
import { ground } from './ground.js';
import { circleContacts } from './world.js';
import { clamp, damp, dist } from './util.js';
import { Input, keyName } from './input.js';
import { buildHeli, topAt, spinRotors } from './response.js';

const SKID = 1.55;                // from the group's origin down to the skids
const MAX_UP = 320;               // m over the ground
const LIVERIES = [{ body: '#e6dfcb', trim: '#c8102e' }, { body: '#356fa3', trim: '#f1eee6' }, { body: '#e2c25f', trim: '#2a2a28' }];   // cream and red, blue and white, yellow and black
const tmp = [], _q = [];
const kn = (id) => { const b = Input.binding(id); return keyName(Input.padActive && b?.pad ? b.pad : b?.keys[0] || b?.keys[1] || b?.pad); };

export class Aircraft {
  constructor(G, pads) {
    this.g = G; this.list = []; this.pilot = null; this.noise = 0;
    const shadow = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.32, depthWrite: false });
    (pads || []).slice(0, 6).forEach((p, i) => {
      const built = buildHeli(false, LIVERIES[i % LIVERIES.length]);
      const blob = new THREE.Mesh(new THREE.CircleGeometry(5.2, 16).rotateX(-Math.PI / 2), shadow);
      const h = { ...built, blob, x: p.x, z: p.z, y: p.y + SKID, heading: p.heading, vx: 0, vy: 0, vz: 0, pitch: 0, roll: 0, rpm: 0, hp: 100, mode: 'parked', t: 0, home: p, yawRate: 0 };
      G.scene.add(h.group, blob);
      this.list.push(h); this.place(h, 0);
    });
    // a little read-out at the bottom of the screen while flying
    const st = document.createElement('style');
    st.textContent = '#flight { position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); z-index: 5; display: none; padding: 5px 16px; background: rgba(28,26,22,.82); border: 2px solid var(--cream, #efe3c6); color: var(--cream, #efe3c6); font: 600 15px Oswald, sans-serif; letter-spacing: 2px; text-shadow: 1px 1px 0 #000; pointer-events: none; }'
      + '#flight b { color: #f2c14e; margin: 0 4px 0 12px; font-weight: 600; } #flight b:first-child { margin-left: 0; } #flight.warn { border-color: #ee4a5f; }';
    document.head.append(st);
    this.el = document.createElement('div'); this.el.id = 'flight'; document.body.append(this.el);
  }

  /** The helicopter standing nearest to (x, z) within `r` metres, if it is on the ground and not wrecked. */
  nearest(x, z, r = 7) {
    let best = null, bd = r;
    for (const h of this.list) if (h.mode === 'parked' || h.mode === 'landed') { const d = dist(h.x, h.z, x, z); if (d < bd) { bd = d; best = h; } }
    return best;
  }

  /** F: get in beside a helicopter, or (when flying one that is on the ground) get out. True if it did something. */
  interact() {
    const p = this.g.player;
    if (this.pilot) { this.leave(); return true; }
    if (p.inCar || this.g.dying) return false;
    const h = this.nearest(p.x, p.z); if (!h) return false;
    this.board(h); return true;
  }

  board(h) {
    const g = this.g, p = g.player;
    this.pilot = h; h.mode = 'landed'; h.t = 0; h.yawRate = 0;
    p.walk = null; p.speed = 0; p.mesh.visible = false; p.x = h.x; p.z = h.z;
    g.driveby?.release?.(); g.combat.reset?.();
    g.rig.snap({ heading: h.heading, inCar: true, cur: 19 });   // (the camera starts out at its flying distance, not close behind the tail with the rotor sweeping across it)
    g.hud.toast('HELICOPTER', `${kn('accelerate')} ${kn('brake')} fly · ${kn('steerLeft')} ${kn('steerRight')} turn · ${kn('handbrake')} climb · ${kn('wheelie')} descend · ${kn('interact')} land and get out`, false, true);
  }

  /** Out of the pilot's seat onto the ground beside the helicopter (it has to be down, and nearly still). */
  leave() {
    const g = this.g, p = g.player, h = this.pilot; if (!h) return;
    const floor = this.floor(h);
    if (h.y - floor > SKID + 1.2 || Math.hypot(h.vx, h.vz) > 5) { g.hud.toast('LAND FIRST', 'Come down onto flat ground before you get out', true); return; }
    const side = (a) => [h.x - Math.cos(h.heading) * a, h.z + Math.sin(h.heading) * a];   // (a: metres out to its right)
    let [x, z] = side(4.6); if (g.grid.pointIn(x, z) || ground.blocked(x, z)) [x, z] = side(-4.6);
    p.x = x; p.z = z; p.heading = h.heading; p.speed = 0; p.mesh.visible = true; p.sync();
    this.pilot = null; h.mode = 'landed';
    g.rig.snap({ heading: p.heading, inCar: false });
    this.el.style.display = 'none';
  }

  /** The pilot is dead (or the helicopter is: eject = the man is thrown clear where it is): it falls. */
  crash(h = this.pilot) {
    if (!h || h.mode === 'wreck') return;
    const g = this.g, p = g.player;
    if (this.pilot === h) {
      this.pilot = null; p.mesh.visible = true; p.x = h.x; p.z = h.z; p.y = 0; p.sync();
      g.rig.snap({ heading: h.heading, inCar: false }); this.el.style.display = 'none';
    }
    h.mode = 'wreck'; h.spin = 2 + Math.random() * 3; h.vy = Math.min(h.vy, 0);
  }

  /** Ground (or a roof) under the helicopter. */
  floor(h) {
    let f = Math.max(0, ground.y(h.x, h.z));   // (the sea is a floor of its own: it hovers over it)
    this.g.grid.query(h.x - 1, h.z - 1, h.x + 1, h.z + 1, _q);
    for (const b of _q) {   // a roof under it, if it is above the roof
      if (b.small) continue;
      const dx = h.x - b.cx, dz = h.z - b.cz, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      if (Math.abs(lx) <= b.hx && Math.abs(lz) <= b.hz && b.h <= h.y - SKID + 0.6 && b.h > f) f = b.h;
    }
    return f;
  }

  place(h, dt) {
    const under = ground.y(h.x, h.z);
    h.group.position.set(h.x, h.y, h.z);
    h.group.rotation.set(h.mode === 'wreck' ? 0.3 : h.pitch, h.heading, h.mode === 'wreck' ? 0.4 : h.roll, 'YXZ');
    h.blob.position.set(h.x, Math.max(under, 0) + 0.06, h.z); h.blob.scale.setScalar(clamp(1 - (h.y - under) / 140, 0.4, 1));
    h.blob.visible = h.mode !== 'wreck';
    spinRotors(h, dt, h.rpm);
    if (h.disc) h.disc.material.opacity = 0.1 * h.rpm * h.rpm;   // (the blur of the rotor: the blades themselves cannot be followed at this speed)
  }

  update(dt, P) {
    const g = this.g, p = g.player;
    this.noise = 0;
    for (const h of this.list) {
      if (h.mode === 'gone') continue;
      if (h === this.pilot) this.fly(h, dt, P);
      else if (h.mode === 'wreck') this.fall(h, dt);
      else { h.rpm = damp(h.rpm, 0, 0.8, dt); }   // (spools down once its pilot has got out)
      this.place(h, dt);
      this.noise = Math.max(this.noise, h.rpm * clamp(1 - dist(h.x, h.z, P.x, P.z) / 200, 0, 1) * 0.7);
    }
    if (this.pilot) { p.mesh.visible = false; p.x = this.pilot.x; p.z = this.pilot.z; p.y = 0; p.heading = this.pilot.heading; return; }
    // on foot: a parked helicopter is solid, and there is a prompt beside it
    for (const h of this.list) if (h.mode === 'parked' || h.mode === 'landed') {
      const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz);
      if (d < 2.3 && d > 1e-3 && !p.inCar) { p.x += (dx / d) * (2.3 - d); p.z += (dz / d) * (2.3 - d); }
    }
    if (!p.inCar && !g.dying && !p.walk) { const h = this.nearest(p.x, p.z); if (h) g.hud.prompt(kn('interact'), 'FLY THE HELICOPTER'); }
  }

  /** A helicopter that has been hit hard enough to fall: it tumbles, smoking, and blows up where it lands. */
  fall(h, dt) {
    const g = this.g;
    h.vy -= 14 * dt; h.y += h.vy * dt; h.heading += (h.spin || 3) * dt; h.rpm = damp(h.rpm, 0.5, 1, dt);
    g.response.puff(h.x, h.y, h.z, '#1c1a18', 1.8, 2.4, 3);
    const floor = topAt(g.grid, h.x, h.z, 3);
    if (h.y <= floor + 1.4) { g.response.explode(h.x, floor, h.z, 14, 80); h.mode = 'gone'; g.scene.remove(h.group, h.blob); }
  }

  fly(h, dt, P) {
    const g = this.g, I = Input;
    h.t += dt;
    h.rpm = damp(h.rpm, 1, 1.5, dt);
    const ready = h.rpm > 0.85;
    const fwd = clamp(I.value('accelerate') - I.value('brake'), -1, 1), yawIn = I.axis('steerRight', 'steerLeft');
    const up = (I.held('handbrake') || I.held('shiftUp') ? 1 : 0) - (I.held('wheelie') || I.held('shiftDown') ? 1 : 0);
    const floor = this.floor(h), air = h.y - floor - SKID, flying = ready && air > 0.35;
    // turning (only in the air or on a lifted skid), and the forward drive
    const yawT = flying ? yawIn * (0.95 - Math.min(0.35, Math.hypot(h.vx, h.vz) * 0.01)) : 0;
    h.yawRate = damp(h.yawRate, yawT, 3.2, dt); h.heading += h.yawRate * dt;
    const fx = Math.sin(h.heading), fz = Math.cos(h.heading), top = fwd > 0 ? 38 : 13, want = flying || (ready && up > 0) ? fwd * top : 0;
    h.vx = damp(h.vx, fx * want, flying ? 0.85 : 1.8, dt); h.vz = damp(h.vz, fz * want, flying ? 0.85 : 1.8, dt);
    // climbing: it holds its height when nothing is pressed (a hover), cannot lift until the rotor is up to speed
    const vyT = ready ? (up > 0 ? 11 : up < 0 ? -Math.min(9, 1.4 + Math.max(0, air) * 0.8) : 0) : 0;   // (it slows as it comes down, so a landing is gentle unless you drop it)
    h.vy = damp(h.vy, vyT, 2.4, dt);
    const ox = h.x, oz = h.z;
    h.x += h.vx * dt; h.z += h.vz * dt; h.y += h.vy * dt;
    // the ground (and what stands on it) holds it up; a hard landing hurts
    const nf = this.floor(h) + SKID;
    if (h.y < nf) { const hit = -h.vy; h.y = nf; if (hit > 7) this.hurt(h, (hit - 6) * 9); h.vy = Math.max(0, h.vy); }
    h.y = Math.min(h.y, ground.y(h.x, h.z) + MAX_UP);
    // buildings: no flying through a wall; a push out, the speed gone, a knock that hurts at speed
    for (const c of circleContacts(g.grid, h.x, h.z, 3.4, tmp, true)) {
      if (c.box.small || c.box.h < h.y - SKID - 0.3) continue;
      h.x += c.nx * c.pen; h.z += c.nz * c.pen;
      const into = -(h.vx * c.nx + h.vz * c.nz);
      if (into > 0) { h.vx += c.nx * into * 1.4; h.vz += c.nz * into * 1.4; if (into > 5) this.hurt(h, (into - 4) * 7); }
    }
    // the lean: nose down with speed, into a turn
    const sp = Math.hypot(h.vx, h.vz), fwdSpeed = h.vx * fx + h.vz * fz;
    h.pitch = damp(h.pitch, flying ? clamp(fwdSpeed * 0.0105, -0.16, 0.34) : 0, 3, dt);
    h.roll = damp(h.roll, flying ? clamp(-h.yawRate * Math.min(1, sp / 16) * 0.38, -0.4, 0.4) : 0, 3, dt);
    h.mode = flying ? 'flying' : 'landed';
    // the player's body is the helicopter's: the police, the hideouts and the maps follow it
    const p = g.player; p.x = h.x; p.z = h.z; p.heading = h.heading; p.speed = sp;
    this.el.style.display = 'block'; this.el.classList.toggle('warn', h.hp < 35);
    this.el.innerHTML = `<b>ALT</b>${Math.max(0, Math.round(h.y - SKID - Math.max(0, ground.y(h.x, h.z))))} m <b>SPEED</b>${Math.round(sp * 3.6)} km/h <b>ROTOR</b>${Math.round(h.rpm * 100)}% <b>HULL</b>${Math.max(0, Math.round(h.hp))}`;
    if (!ready) g.hud.prompt('', 'ROTOR SPOOLING UP');
    else if (!flying && up <= 0) g.hud.prompt(kn('interact'), 'GET OUT') ;
    if (h.hp <= 0) { g.hud.toast('HELICOPTER DOWN', '', true); this.crash(h); }
    void ox; void oz; void P;
  }

  hurt(h, amount) {
    h.hp -= amount; this.g.rig.shake = Math.max(this.g.rig.shake, clamp(amount / 30, 0.2, 1));
    if (h.hp < 40) this.g.hud.toast('HELICOPTER DAMAGED', 'It will not take much more', true);
  }

  /** Everything back as it was (a new game, a mission restart): the helicopters stand on their pads again. */
  reset() {
    if (this.pilot) { this.pilot = null; this.el.style.display = 'none'; }
    for (const h of this.list) {
      if (h.mode === 'gone') { this.g.scene.add(h.group, h.blob); h.hp = 100; }
      h.hp = 100; h.mode = 'parked'; h.x = h.home.x; h.z = h.home.z; h.y = h.home.y + SKID; h.heading = h.home.heading; h.vx = h.vy = h.vz = 0; h.pitch = h.roll = 0; h.rpm = 0; this.place(h, 0);
    }
  }
}
