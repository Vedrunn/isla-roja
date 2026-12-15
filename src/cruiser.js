// The patrol car: the '57 four-door sedan of the civilians (classics.js), painted in the police's white and blue, with a light bar on the roof (the red and the blue lamp
// flash in turn while the siren is on, and glow into the air), POLICÍA on both doors, a siren horn on the bar and a spotlight on the driver's pillar.
// Everything is added to the finished sedan: the sedan's own mesh is used as it is (so the door, the steering wheel and the driver work as they do in any other car).
import * as THREE from 'three';
import { buildSedan } from './classics.js';

const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), side = new THREE.Vector3(-1, 0, 0), from = new THREE.Vector3();
const std = (o) => new THREE.MeshStandardMaterial(o);
let measured = null, lettering = null, glowMap = null;

/** First hit of a ray (from a point, in a direction) on the car's close-up body: the distance, or null. */
function hit(root, origin, dir) {
  ray.set(origin, dir); ray.far = 8;
  const h = ray.intersectObject(root, true).filter((i) => i.object.isMesh && !i.object.material?.transparent);
  return h.length ? h[0] : null;
}

/** Where the roof is and how far out the doors' skin stands (read off the model itself, once: the cars share their meshes). */
function measure(car) {
  if (measured) return measured;
  car.group.updateMatrixWorld(true);
  const near = car.body.children[0].levels[0].object;
  // (the lowest of the roof heights over the cabin: the bar sits on the flat of it)
  let roof = 9; for (const z of [-0.5, -0.3, -0.1, 0.1]) { const h = hit(near, from.set(0, 3, z), down); if (h) roof = Math.min(roof, 3 - h.distance); }
  if (roof === 9) roof = 1.42;
  let skin = 0; for (const z of [-0.15, -0.4, -0.7]) for (const y of [0.62, 0.8]) { const h = hit(near, from.set(3, y, z), side); if (h) skin = Math.max(skin, 3 - h.distance); }
  measured = { roof, skin: skin || 0.97 };
  return measured;
}

/** "POLICÍA" in blue block letters with a white edge, so it reads on the white of the door and on its blue band alike. */
function lettersTexture() {
  if (lettering) return lettering;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.font = '700 92px Oswald, "Arial Narrow", Arial, sans-serif';
  g.lineWidth = 15; g.strokeStyle = '#f4f1e8'; g.strokeText('POLICÍA', 256, 68, 480);
  g.fillStyle = '#17358a'; g.fillText('POLICÍA', 256, 68, 480);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (lettering = t);
}

/** A soft round glow for the lamps (additive, so it brightens whatever is behind it). */
function glowTexture() {
  if (glowMap) return glowMap;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,0.55)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return (glowMap = new THREE.CanvasTexture(c));
}

export function buildCruiser(c1, c2) {
  const car = buildSedan(c1, c2), { roof, skin } = measure(car), body = car.body;

  // ---- the light bar
  const bar = new THREE.Group(); bar.position.set(0, roof, -0.12); body.add(bar);
  const dark = std({ color: '#17181a', roughness: 0.5, metalness: 0.4 }), chrome = std({ color: '#c9ccd0', roughness: 0.25, metalness: 0.9 });
  const part = (geo, material, x, y, z) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = true; bar.add(m); return m; };
  part(new THREE.BoxGeometry(1.06, 0.045, 0.27), dark, 0, 0.0225, 0);                                      // the base
  part(new THREE.BoxGeometry(0.05, 0.05, 0.3), dark, 0.53, 0.025, 0); part(new THREE.BoxGeometry(0.05, 0.05, 0.3), dark, -0.53, 0.025, 0);
  part(new THREE.CylinderGeometry(0.075, 0.09, 0.1, 14), chrome, 0, 0.095, 0);                              // the siren horn between the lamps
  part(new THREE.BoxGeometry(0.62, 0.025, 0.12).rotateX(0.0), dark, 0, 0.0575, 0);
  const lights = [];
  [[0.27, '#d11414', '#ff0c0c'], [-0.27, '#1d46c8', '#2a5cff']].forEach(([x, color, glow]) => {   // (+x is the car's left: the red lamp there, the blue on the right)
    const lens = std({ color, emissive: glow, emissiveIntensity: 0, roughness: 0.2, metalness: 0.15, transparent: true, opacity: 0.94 });
    const m = part(new THREE.BoxGeometry(0.4, 0.13, 0.22), lens, x, 0.11, 0);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false }));
    halo.scale.setScalar(1.6); halo.position.set(x, 0.14, 0); bar.add(halo);
    halo.onBeforeRender = () => { halo.material.opacity = Math.min(0.6, m.material.emissiveIntensity * 0.2); };   // (the glow follows the lamp: car.js flashes the lamps)
    lights.push(m);
  });
  car.lights = lights;

  // ---- POLICÍA on the doors (the driver's door carries it as it swings open)
  const mat = std({ map: lettersTexture(), transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
  const W = 0.78, H = 0.195, yc = 0.64, plane = () => new THREE.PlaneGeometry(W, H);
  const near = body.children[0].levels[0].object;
  const right = new THREE.Mesh(plane().rotateY(-Math.PI / 2), mat); right.position.set(-(skin + 0.008), yc, -0.5); near.add(right);   // the passenger's side
  if (car.door) {
    const left = new THREE.Mesh(plane().rotateY(Math.PI / 2), mat), pv = car.door.pivot;
    left.position.set(skin + 0.008 - pv.position.x, yc, -0.45 - pv.position.z); pv.add(left);   // the door's own frame: out from the hinge, back along it
  } else { const left = new THREE.Mesh(plane().rotateY(Math.PI / 2), mat); left.position.set(skin + 0.008, yc, -0.45); near.add(left); }
  return car;
}
