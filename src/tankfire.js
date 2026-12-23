// The AMX-30's 105 mm gun, for the player who drives it. While you are in a tank:
//   a triangular crosshair you move about the screen with the mouse (the camera turns only when it reaches the edge of its box); the turret turns, slowly, to point where the cross does, LEFT CLICK fires, and the gun takes about three seconds to load again.
// The shell goes from the muzzle to whatever the camera's ray meets first (a building, the ground, a car), takes its time to get there, and blows up there with the same
// fireball as the army's tank shells (response.js explode). The gun kicks back, the tank rocks and the camera shakes. It is a crime, of course.
import * as THREE from 'three';
import { raycast } from './world.js';
import { ground } from './ground.js';
import { clamp, angleWrap, dist } from './util.js';
import { Input, keyName } from './input.js';

const RELOAD = 3.0, SPEED = 230, RANGE = 340, TURN = 1.6;       // s, m/s, m, rad/s the turret turns at
const _d = new THREE.Vector3(), _o = new THREE.Vector3();

export class TankGun {
  constructor(G, camera) {
    this.g = G; this.cam = camera; this.shells = []; this.reload = 0; this.t = { aim: 0, ready: false }; this.rx = 0; this.ry = 0;   // rx, ry: the crosshair's place on the screen, in pixels from its middle
    const st = document.createElement('style');
    st.textContent = '#cannon { position: fixed; left: 50%; bottom: 62px; transform: translateX(-50%); z-index: 5; display: none; padding: 5px 16px; background: rgba(28,26,22,.82); border: 2px solid var(--cream, #efe3c6); color: var(--cream, #efe3c6); font: 600 15px Oswald, sans-serif; letter-spacing: 2px; text-shadow: 1px 1px 0 #000; pointer-events: none; }'
      + '#cannon b { color: #f2c14e; margin-right: 8px; font-weight: 600; } #cannon.wait { border-color: #ee4a5f; } #cannon.wait b { color: #ee4a5f; }';
    document.head.append(st);
    this.el = document.createElement('div'); this.el.id = 'cannon'; document.body.append(this.el);
    this.lab = document.createElement('b'); this.txt = document.createElement('span'); this.el.append(this.lab, this.txt); this.lab.textContent = '105 mm';
    // the crosshair: a triangle over the middle of the screen, where the camera's ray (and so the shell) goes. Gold when the gun is loaded, red while it loads
    const cs = document.createElement('style');
    cs.textContent = '#tankcross { position: fixed; left: 50%; top: 50%; width: 46px; height: 46px; margin: -27px 0 0 -23px; will-change: transform; z-index: 5; display: none; pointer-events: none; filter: drop-shadow(0 0 2px rgba(0,0,0,.8)); }'
      + '#tankcross polygon { fill: none; stroke: #f2c14e; stroke-width: 2.6; stroke-linejoin: miter; } #tankcross circle { fill: #f2c14e; }'
      + '#tankcross.wait polygon { stroke: #ee4a5f; } #tankcross.wait circle { fill: #ee4a5f; }';
    document.head.append(cs);
    this.cross = document.createElement('div'); this.cross.id = 'tankcross';
    this.cross.innerHTML = '<svg width="46" height="46" viewBox="0 0 46 46"><polygon points="23,5 42,39 4,39"/><circle cx="23" cy="27" r="1.9"/></svg>';
    document.body.append(this.cross);
    this.mat = new THREE.MeshBasicMaterial({ color: '#ffe9a8' });
    this.geo = new THREE.CylinderGeometry(0.07, 0.07, 0.9, 6).rotateX(Math.PI / 2);
  }

  /** The mouse moves the crosshair about the screen; only what carries it past the edge of its box (a third of the screen either way) turns the camera. Takes and
   *  returns the look in the camera's own units (main.js: orbit); on foot or in a car it hands it back unchanged. */
  steer(x, y) {
    if (!this.cur) return [x, y];
    const LX = innerWidth * 0.34, LY = innerHeight * 0.3, nx = this.rx + x, ny = this.ry + y;
    this.rx = clamp(nx, -LX, LX); this.ry = clamp(ny, -LY, LY);
    return [nx - this.rx, ny - this.ry];
  }

  /** The ray from the camera through the crosshair, into _d (and the camera's place into _o). */
  ray() {
    const cam = this.cam, o = cam.getWorldPosition(_o);
    _d.set((this.rx / (innerWidth / 2)), -(this.ry / (innerHeight / 2)), 0.5).unproject(cam).sub(o).normalize();
    return { o, d: _d };
  }

  /** Called every frame while playing. `I`: the input (idle while dying, boarding...). */
  update(dt, I) {
    const g = this.g, car = g.player.inCar, tank = car && car.spec.tracked && car.health > 0 ? car : null;
    this.flyShells(dt);
    if (!tank) { this.el.style.display = 'none'; this.cross.style.display = 'none'; this.cur = null; this.rx = this.ry = 0; return; }
    if (this.cur !== tank) { this.cur = tank; this.t.aim = tank.heading; this.reload = 1.2; g.hud.toast('AMX-30', `${keyName(Input.binding('vehFire')?.keys[0] || 'Mouse0')} fires the 105 mm gun · the turret follows the camera`, false, true); }
    const turret = tank.body.userData.turret, gun = tank.body.userData.gun;
    // the turret follows where the crosshair points
    this.cam.updateMatrixWorld(); this.ray();
    const want = Math.atan2(_d.x, _d.z), diff = angleWrap(want - this.t.aim), step = clamp(diff, -TURN * dt, TURN * dt);
    this.t.aim = angleWrap(this.t.aim + step);
    if (turret) turret.rotation.y = angleWrap(this.t.aim - tank.heading);
    this.reload = Math.max(0, this.reload - dt);
    tank.kick = Math.max(0, (tank.kick || 0) - dt * 2.2);
    if (gun) gun.position.z = (gun.userData.z0 ?? 0) + 0.55 * Math.pow(tank.kick, 1.5);   // (the barrel slides back along its own length: +z in the model's frame)
    // fire
    if (I.hit('vehFire') && this.reload <= 0 && !g.dying && !g.combat.wheelOpen) this.fire(tank);
    this.el.style.display = g.state === 'play' ? 'block' : 'none';
    this.el.classList.toggle('wait', this.reload > 0);
    this.cross.style.display = g.state === 'play' && !g.dying ? 'block' : 'none'; this.cross.classList.toggle('wait', this.reload > 0); this.cross.style.transform = `translate(${this.rx}px, ${this.ry}px)`;
    this.txt.textContent = this.reload > 0 ? `LOADING ${this.reload.toFixed(1)}` : `READY · ${keyName(Input.binding('vehFire')?.keys[0] || 'Mouse0')}`;
  }

  /** Where the camera's ray meets the world: a building, the ground, or a car. */
  target(from, own) {
    const g = this.g, { o, d } = this.ray();
    const skip = Math.max(0, (from.x - o.x) * d.x + (from.y - o.y) * d.y + (from.z - o.z) * d.z);      // (start level with the tank, so nothing behind it is hit)
    let tHit = RANGE;
    const e = { x: o.x + d.x * RANGE, y: o.y + d.y * RANGE, z: o.z + d.z * RANGE };
    const f = raycast(g.grid, o.x, o.y, o.z, e.x, e.y, e.z); if (f < 1) tHit = Math.min(tHit, Math.max(skip, f * RANGE));
    for (let t = skip + 4; t < tHit; t += 4) {                                                            // the ground (a hill) and the sea
      const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t;
      if (y <= Math.max(0, ground.y(x, z)) + 0.1) { tHit = t; break; }
    }
    for (const c of g.cars) {
      if (c === own) continue;
      const vx = c.x - o.x, vy = ground.y(c.x, c.z) + 1.2 - o.y, vz = c.z - o.z, t = vx * d.x + vy * d.y + vz * d.z;
      if (t <= skip + 3 || t >= tHit) continue;
      const px = vx - d.x * t, py = vy - d.y * t, pz = vz - d.z * t;
      if (Math.hypot(px, py, pz) < 2.4) tHit = t;
    }
    const hit = { x: o.x + d.x * tHit, y: o.y + d.y * tHit, z: o.z + d.z * tHit };
    hit.y = Math.max(hit.y, Math.max(0, ground.y(hit.x, hit.z)));
    return hit;
  }

  fire(tank) {
    const g = this.g, a = this.t.aim, fx = Math.sin(a), fz = Math.cos(a);
    const muzzle = new THREE.Vector3(tank.x + fx * 4.6, ground.y(tank.x, tank.z) + 2.55, tank.z + fz * 4.6);
    const hit = this.target(muzzle, tank);
    const dir = new THREE.Vector3(hit.x - muzzle.x, hit.y - muzzle.y, hit.z - muzzle.z), len = Math.max(dir.length(), 1);
    dir.normalize();
    const mesh = new THREE.Mesh(this.geo, this.mat); mesh.position.copy(muzzle); mesh.lookAt(muzzle.clone().add(dir)); mesh.frustumCulled = false; g.scene.add(mesh);
    this.shells.push({ mesh, from: muzzle.clone(), dir, len, t: 0, T: len / SPEED, hit });
    this.reload = RELOAD; tank.kick = 1;
    g.response.puff(muzzle.x, muzzle.y, muzzle.z, '#d8d0bf', 2.2, 1.3, 0.8);
    g.response.puff(muzzle.x + fx * 1.2, muzzle.y, muzzle.z + fz * 1.2, '#8a8478', 1.4, 1.0, 0.5);
    g.combat.bang(220, 1, undefined, muzzle.x, muzzle.z);
    g.rig.shake = Math.max(g.rig.shake, 0.55);
    tank.vx -= fx * 0.35; tank.vz -= fz * 0.35;                                    // the recoil pushes the whole tank back a little
    g.wanted.crime('tankFire', { x: tank.x, z: tank.z });
  }

  flyShells(dt) {
    const g = this.g;
    for (const s of this.shells) {
      s.t += dt;
      const k = clamp(s.t / s.T, 0, 1);
      s.mesh.position.copy(s.from).addScaledVector(s.dir, s.len * k);
      if (k >= 1) { g.scene.remove(s.mesh); s.done = true; g.response.explode(s.hit.x, s.hit.y, s.hit.z, 9, 90, null, true); }
    }
    if (this.shells.some((s) => s.done)) this.shells = this.shells.filter((s) => !s.done);
  }

  clear() { for (const s of this.shells) this.g.scene.remove(s.mesh); this.shells = []; this.el.style.display = 'none'; this.cross.style.display = 'none'; this.cur = null; this.rx = this.ry = 0; }
}
