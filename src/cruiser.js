// The patrol car: the '57 four-door sedan of the civilians (classics.js), painted in the police's white and blue, with a light bar on the roof (the red and the blue lamp
// flash in turn while the siren is on, and glow into the air), POLICÍA on both doors, a siren horn on the bar and a spotlight on the driver's pillar.
// Everything is added to the finished sedan: the sedan's own mesh is used as it is (so the door, the steering wheel and the driver work as they do in any other car).
import * as THREE from 'three';
import { buildSedan } from './classics.js';

const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), side = new THREE.Vector3(-1, 0, 0), from = new THREE.Vector3();
const std = (o) => new THREE.MeshStandardMaterial(o);
let measured = null, glowMap = null;
const lettering = {};   // the door lettering, by livery (see lettersTexture)
const _hsl = {};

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

/** "POLICÍA" in block letters with an edge in the other tone, so it reads on its door: blue on white for the white and blue car, white on black for the all black one (the black and white one is painted: livery.js). */
function lettersTexture(kind) {
  if (lettering[kind]) return lettering[kind];
  const [fill, edge] = { blue: ['#17358a', '#f4f1e8'], white: ['#f1eee4', '#0e0f11'] }[kind];
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.font = '700 92px Oswald, "Arial Narrow", Arial, sans-serif';
  g.lineWidth = 15; g.strokeStyle = edge; g.strokeText('POLICÍA', 256, 68, 480);
  g.fillStyle = fill; g.fillText('POLICÍA', 256, 68, 480);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (lettering[kind] = t);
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

/** The shapes of its gear, made once and shared by every patrol car. (Each car had its own, some twenty of them, and they stayed on the graphics card for good when it drove off: a long chase left hundreds behind.) */
const shapes = new Map(), shape = (key, make) => { let g = shapes.get(key); if (!g) shapes.set(key, (g = make())); return g; };
const box = (w, h, d) => shape(`box ${w} ${h} ${d}`, () => new THREE.BoxGeometry(w, h, d));

export function buildCruiser(c1, c2) {
  const blackCar = new THREE.Color(c1).getHSL(_hsl).l < 0.3, blackWhite = blackCar && new THREE.Color(c2).getHSL(_hsl).l > 0.6;   // (a black car, or a black and white one with white doors)
  const car = buildSedan(c1, c2, blackWhite ? { cabin: 'police', livery: 'blackwhite' } : { cabin: 'police' }), { roof, skin } = measure(car), body = car.body;   // (the black and white car is painted on the body: livery.js)

  // ---- the light bar
  const bar = new THREE.Group(); bar.position.set(0, roof, -0.12); body.add(bar);
  const dark = std({ color: '#17181a', roughness: 0.5, metalness: 0.4 }), chrome = std({ color: '#c9ccd0', roughness: 0.25, metalness: 0.9 });
  const part = (geo, material, x, y, z) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = true; bar.add(m); return m; };
  part(box(1.06, 0.045, 0.27), dark, 0, 0.0225, 0);                                      // the base
  part(box(0.05, 0.05, 0.3), dark, 0.53, 0.025, 0); part(box(0.05, 0.05, 0.3), dark, -0.53, 0.025, 0);
  part(shape('horn', () => new THREE.CylinderGeometry(0.075, 0.09, 0.1, 14)), chrome, 0, 0.095, 0);                              // the siren horn between the lamps
  part(box(0.62, 0.025, 0.12), dark, 0, 0.0575, 0);
  const lights = [];
  [[0.27, '#d11414', '#ff0c0c'], [-0.27, '#1d46c8', '#2a5cff']].forEach(([x, color, glow]) => {   // (+x is the car's left: the red lamp there, the blue on the right)
    const lens = std({ color, emissive: glow, emissiveIntensity: 0, roughness: 0.2, metalness: 0.15, transparent: true, opacity: 0.94 });
    const m = part(box(0.4, 0.13, 0.22), lens, x, 0.11, 0);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false }));
    halo.scale.setScalar(1.6); halo.position.set(x, 0.14, 0); bar.add(halo);
    halo.onBeforeRender = () => { halo.material.opacity = Math.min(0.6, m.material.emissiveIntensity * 0.2); };   // (the glow follows the lamp: car.js flashes the lamps)
    lights.push(m);
  });
  car.lights = lights;

  car.fusion.build = null;   // (its lettering and gear hang on the door and the body: it is never drawn as one parked mesh, carfuse.js)
  const near = body.children[0].levels[0].object;
  if (!blackWhite) {
    // ---- POLICÍA on the doors (the driver's door carries it as it swings open)
    const mat = std({ map: lettersTexture(blackCar ? 'white' : 'blue'), transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
    const W = 0.78, H = 0.195, yc = 0.64, plane = (turn) => shape(`letters ${turn}`, () => new THREE.PlaneGeometry(W, H).rotateY(turn));
    const right = new THREE.Mesh(plane(-Math.PI / 2), mat); right.position.set(-(skin + 0.008), yc, -0.5); near.add(right);   // the passenger's side
    if (car.door) {
      const left = new THREE.Mesh(plane(Math.PI / 2), mat), pv = car.door.pivot;
      left.position.set(skin + 0.008 - pv.position.x, yc, -0.45 - pv.position.z); pv.add(left);   // the door's own frame: out from the hinge, back along it
    } else { const left = new THREE.Mesh(plane(Math.PI / 2), mat); left.position.set(skin + 0.008, yc, -0.45); near.add(left); }
  } else {
    // ---- the black and white car has the doors, roof, badge and lettering painted on (livery.js), and a cruiser's gear: a push bar on the front bumper, a spotlight on the driver's pillar
    const steel = std({ color: '#0f1012', roughness: 0.38, metalness: 0.75 }), shine = std({ color: '#d4d7db', roughness: 0.2, metalness: 0.95 });
    const add = (parent, geo, material, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = true; parent.add(m); return m; };
    const tube = (r, len, along = '') => shape(`tube ${r} ${len} ${along}`, () => { const g = new THREE.CylinderGeometry(r, r, len, 10); return along === 'x' ? g.rotateZ(Math.PI / 2) : along === 'z' ? g.rotateX(Math.PI / 2) : g; });
    const pb = new THREE.Group(); body.add(pb);
    add(pb, tube(0.028, 1.08, 'x'), steel, 0, 0.66, 2.9);                                  // the bar across
    add(pb, tube(0.028, 1.08, 'x'), steel, 0, 0.5, 2.9);                                   // and a second one under it
    for (const x of [0.54, -0.54]) { add(pb, tube(0.03, 0.2), steel, x, 0.58, 2.9); add(pb, tube(0.024, 0.2, 'z'), steel, x, 0.58, 2.8); }   // the uprights, and the arms back to the bumper
    add(pb, tube(0.024, 0.16), steel, 0, 0.58, 2.9);
    const spot = new THREE.Group(); spot.position.set(0.8, 1.13, 0.62); spot.rotation.set(0, 0.12, 0); body.add(spot);
    add(spot, tube(0.055, 0.17, 'z'), shine, 0, 0, 0.06);                                  // the housing
    add(spot, shape('lens', () => new THREE.CircleGeometry(0.048, 16)), std({ color: '#fff6d8', emissive: '#fff1c0', emissiveIntensity: 0.5, roughness: 0.2 }), 0, 0, 0.146);   // the lens
    add(spot, tube(0.014, 0.12, 'x'), shine, -0.05, -0.02, -0.02);                         // the handle back to the pillar
  }
  return car;
}
