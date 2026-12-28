// The cars' cabins on an empty plate, without the city: pictures from the driver's eyes, over the shoulder, through the windows and through the open door.
// In the console of /tests/interiorlab.html: LAB.sheet('sedan'), LAB.view('sedan', 'eye').
import * as THREE from 'three';
import { Car, MODELS } from '/src/car.js';
import { loadVehicleModels } from '/src/vehmodels.js';
import { sunMaps } from '/src/shadows.js';
import { cabinView, useSceneEnv, setKitGlow } from '/src/carkit.js';

export const CARS = ['taxi', 'sedan', 'coupe', 'cabrio', 'muscle', 'volga', 'chevy', 'police', 'jeep', 'truck', 'armytruck', 'soviet', 'compact', 'pickup', 'bus'];
/** Pictures: where the camera is, from the eye of the driver (x left, y up, z forward, m) or in the car's own space (`car`), and what it looks at. */
const VIEWS = {
  eye: { eye: [0, 0, 0], look: [0, -0.1, 1], fov: 60 },
  dash: { eye: [-0.12, 0.0, -0.1], look: [-0.2, -0.55, 1], fov: 62 },
  right: { eye: [0, 0.02, 0], look: [-1, -0.42, 0.45], fov: 66 },
  left: { eye: [-0.2, 0.0, -0.05], look: [1, -0.55, 0.45], fov: 66 },
  down: { eye: [0, 0.03, 0], look: [-0.06, -1, 0.55], fov: 70 },
  back: { eye: [-0.3, 0.05, 0.2], look: [-0.1, -0.35, -1], fov: 70 },
  roof: { eye: [-0.3, -0.25, -0.1], look: [0.1, 0.6, 0.7], fov: 75 },
  gauges: { eye: [0, -0.05, 0.12], look: [0, -0.42, 1], fov: 34 },
  out: { car: [3.6, 1.75, 2.4], at: [0, 0.95, 0], fov: 32 },
  door: { car: [2.6, 1.45, -0.7], at: [0.1, 0.8, 0.25], fov: 40, open: 1 },
  screen: { car: [1.0, 1.9, 3.2], at: [0, 1.0, 0], fov: 32 },
  top: { car: [0.4, 4.2, -0.6], at: [0, 0.8, 0], fov: 32 },
};
export async function boot() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; sunMaps(renderer);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.setPixelRatio(1); document.body.append(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#aebccb');
  const sun = new THREE.DirectionalLight('#fff2dc', 3.0); sun.position.set(6, 12, 7); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, far: 40 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6d6a64', roughness: 1 })); floor.receiveShadow = true;
  const sky = new THREE.HemisphereLight('#cfe0ff', '#7a7264', 0.9);
  scene.add(sun, sun.target, sky, floor);
  // a sky to be mirrored in the chrome, as the game's own (sky.js) is
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 64);
  for (const [at, color] of [[0, '#5f86bd'], [0.42, '#c9d8e6'], [0.5, '#f1e7d2'], [0.53, '#7d7466'], [1, '#4a443b']]) grad.addColorStop(at, color); g.fillStyle = grad; g.fillRect(0, 0, 128, 64);
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(t).texture; scene.environmentIntensity = 0.55; useSceneEnv();
  await loadVehicleModels();
  const I = await import('/src/interiors.js').catch(() => null); await I?.loadInteriors?.();
  const L = { THREE, renderer, scene, sun, sky, MODELS, CARS, VIEWS, I, camera: new THREE.PerspectiveCamera(60, 1, 0.03, 300), car: null };
  L.use = (model, colors) => {
    if (L.car?.model === model && !colors) return L.car;
    if (L.car) { scene.remove(L.car.group); }
    const k = Math.random; Math.random = () => 0.3; try { L.car = new Car(scene, { model, x: 0, z: 0, heading: 0, colors }); } finally { Math.random = k; }
    L.car.syncMesh(0); return L.car;
  };
  L.eye = (car) => { const m = car.seat?.children[0]; return m ? new THREE.Vector3(m.position.x, m.position.y + 1.6 * (m.scale.y || 1) + (/taxi|cabrio|muscle/.test(car.model) ? 0.07 : 0.06), m.position.z + 0.08) : new THREE.Vector3(0.42, 1.62, 0.2); };
  L.night = (k) => { sun.intensity = k ? 0.02 : 3; sky.intensity = k ? 0.12 : 0.9; scene.environmentIntensity = k ? 0.04 : 0.55; scene.background.set(k ? '#0a0e16' : '#aebccb'); setKitGlow(k); L.I?.setInteriorGlow?.(k); };
  L.rev = 0;
  /** One view of a car: a name from VIEWS or one written out. */
  L.view = (model, name, w = 960, h = 600, colors) => { L.tiles([[model, name, colors]], w, h, 1); return `${w}x${h}`; };
  L.tiles = (list, w = 480, h = 320, cols = 3) => {
    const rows = Math.ceil(list.length / cols); renderer.setSize(w * cols, h * rows); renderer.setScissorTest(true);
    list.forEach(([model, name, colors], i) => {
      const v = typeof name === 'string' ? VIEWS[name] : name, car = L.use(model, colors), cam = L.camera, X = (i % cols) * w, Y = (rows - 1 - Math.floor(i / cols)) * h;
      const inside = !!v.eye; car.fpv = inside; car.driver = inside ? 'player' : null; if (car.seat) car.seat.visible = false;
      if (car.body.children[0]?.levels) cabinView(car, inside && !/taxi|cabrio/.test(model));
      if (car.door) { car.door.angle = (v.open || 0) * car.door.max; car.door.pivot.rotation.y = -car.door.angle; car.door.target = 0; }
      const p = inside ? L.eye(car).add(new THREE.Vector3(...v.eye)) : new THREE.Vector3(...v.car); car.fusion?.wake();
      cam.aspect = w / h; cam.fov = v.fov; cam.near = 0.03; cam.updateProjectionMatrix(); cam.position.copy(p); cam.lookAt(inside ? p.clone().add(new THREE.Vector3(...v.look)) : new THREE.Vector3(...v.at));
      renderer.setViewport(X, Y, w, h); renderer.setScissor(X, Y, w, h); renderer.render(scene, cam); renderer.render(scene, cam);
    });
    renderer.setScissorTest(false); return `${w * cols}x${h * rows}`;
  };
  L.sheet = (model, names = ['eye', 'dash', 'right', 'left', 'down', 'back', 'roof', 'out', 'door'], w = 440, h = 290, cols = 3) => L.tiles(names.map((n) => [model, n]), w, h, cols);
  /** The picture on the canvas, to the test server's folder. */
  L.save = async (name) => { const b = await new Promise((r) => renderer.domElement.toBlob(r, 'image/jpeg', 0.92)); await fetch('/__save/' + name, { method: 'POST', body: b }); return name; };
  return L;
}
