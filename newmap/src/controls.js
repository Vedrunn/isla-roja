// Four ways to look at the map: orbit (overview), float (free flight), walk (eye height on the
// ground) and drive (a car, see car.js).
import * as THREE from 'three';
import { OrbitControls } from '/node_modules/three/examples/jsm/controls/OrbitControls.js'; // (Isla Roja's vendored three has no controls)

const HELP = {
  orbit: 'Left drag: rotate · Right drag: pan · Wheel: zoom\n2: float from here · 3: walk here (centre of view)',
  fly: 'Click to look with the mouse, or drag (Esc frees it)\nWASD: move · Space / E: up · C / Q: down\nShift: fast · Alt: slow · Wheel: speed',
  walk: 'Click to look with the mouse, or drag (Esc frees it)\nWASD: walk · Shift: run · Space: jump',
  drive: 'W / S: drive, brake, reverse · A / D: steer\nSpace: handbrake · R: back on the road\n1: get out (overview)',
};

export function makeControls(camera, dom, heightAt, onMode) {
  const orbit = new OrbitControls(camera, dom);
  orbit.enableDamping = true;
  orbit.maxPolarAngle = Math.PI * 0.49;
  orbit.minDistance = 20;
  orbit.maxDistance = 9000;
  orbit.screenSpacePanning = false;

  const keys = new Set();
  let mode = 'orbit';
  let car = null;
  let yaw = 0, pitch = 0, flySpeed = 60, vy = 0;
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    keys.add(e.code);
    if (e.code === 'Digit1') setMode('orbit');
    if (e.code === 'Digit2') setMode('fly');
    if (e.code === 'Digit3') setMode('walk');
    if (e.code === 'Digit4') setMode('drive');
    if ((e.code === 'Space' || e.code.startsWith('Arrow')) && mode !== 'orbit') e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // Look around: click to capture the mouse; where the page may not capture it (some embedded
  // browsers), hold the left button and drag instead.
  let dragging = false;
  dom.addEventListener('click', () => {
    if (mode === 'orbit' || mode === 'drive' || document.pointerLockElement === dom) return;
    try { const p = dom.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* drag instead */ }
  });
  dom.addEventListener('mousedown', (e) => { if (e.button === 0 && mode !== 'orbit') dragging = true; });
  addEventListener('mouseup', () => { dragging = false; });
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== dom && !dragging) return;
    yaw -= e.movementX * 0.0022;
    pitch = Math.max(-1.55, Math.min(1.55, pitch - e.movementY * 0.0022));
  });
  dom.addEventListener('wheel', (e) => {
    if (mode !== 'fly') return;
    flySpeed = Math.max(5, Math.min(800, flySpeed * (e.deltaY > 0 ? 0.85 : 1.18)));
  }, { passive: true });

  function takeLookFromCamera() {
    euler.setFromQuaternion(camera.quaternion);
    yaw = euler.y; pitch = euler.x;
  }

  function setMode(m) {
    if (m === mode) return;
    if (m === 'drive' && !car) return;
    if (m === 'drive') {
      if (document.pointerLockElement) document.exitPointerLock();
      orbit.enabled = false;
      // the car turns up on the road nearest to the middle of the view (or where you stand)
      const at = mode === 'orbit' ? orbit.target : camera.position;
      car.enter(at.x, at.z);
    } else if (m === 'orbit') {
      if (document.pointerLockElement) document.exitPointerLock();
      // look down at where we were standing
      const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
      const target = camera.position.clone().addScaledVector(dir, 150);
      target.y = heightAt(target.x, target.z);
      if (camera.position.y - target.y < 60) camera.position.y = target.y + 120;
      orbit.target.copy(target);
      orbit.enabled = true;
    } else {
      orbit.enabled = false;
      if (m === 'walk' && mode === 'orbit') {
        // drop to the ground at the centre of the view, facing the way the camera faced
        const t = orbit.target;
        camera.position.set(t.x, heightAt(t.x, t.z) + 1.7, t.z);
        takeLookFromCamera(); pitch = 0; vy = 0;
      } else {
        takeLookFromCamera();
        if (m === 'walk') { pitch = Math.max(-0.6, Math.min(0.6, pitch)); vy = 0; }
      }
    }
    mode = m;
    onMode(mode, HELP[mode]);
  }

  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();

  function update(dt) {
    if (mode === 'orbit') { orbit.update(); return; }
    if (mode === 'drive') { car.update(dt, keys, camera); return; }
    euler.set(pitch, yaw, 0); camera.quaternion.setFromEuler(euler);
    const k = (c) => keys.has(c) ? 1 : 0;
    const f = k('KeyW') - k('KeyS'), r = k('KeyD') - k('KeyA');

    if (mode === 'fly') {
      camera.getWorldDirection(fwd);
      right.crossVectors(fwd, camera.up).normalize();
      const up = (k('Space') + k('KeyE')) - (k('KeyC') + k('KeyQ'));
      const speed = flySpeed * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 4 : 1) * (keys.has('AltLeft') ? 0.25 : 1);
      move.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, r).addScaledVector(camera.up, up);
      if (move.lengthSq() > 0) camera.position.addScaledVector(move.normalize(), speed * dt);
      const floor = Math.max(heightAt(camera.position.x, camera.position.z), 0) + 1.0;
      if (camera.position.y < floor) camera.position.y = floor;
    } else {
      fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      right.set(-fwd.z, 0, fwd.x);
      const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 14 : 5;
      move.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, r);
      if (move.lengthSq() > 0) camera.position.addScaledVector(move.normalize(), speed * dt);
      const ground = heightAt(camera.position.x, camera.position.z);
      const eye = Math.max(ground, -1.2) + 1.7;     // wade a little into the sea, no deeper
      vy -= 20 * dt;
      camera.position.y += vy * dt;
      if (camera.position.y <= eye) {
        camera.position.y = eye; vy = 0;
        if (keys.has('Space')) vy = 6;
      }
    }
  }

  return {
    update, setMode, orbit, help: HELP,
    attachCar(c) { car = c; },
    get mode() { return mode; }, get flySpeed() { return flySpeed; },
  };
}
