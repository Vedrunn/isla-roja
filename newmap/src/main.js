// La Habana 1972 — 3D map preview, in Isla Roja's skin: its sky, sun and sea, its lawn and grass, its asphalt, paint and street lamps,
// its building facades and stone, its trees and palms, and its cars to drive (no people, no traffic: the map only).
import * as THREE from 'three';
import { loadTerrain } from './terrain.js';
import { makeControls } from './controls.js';
import { buildRoads, ROAD_WIDTH, SIDEWALK } from './roads.js';
import { buildBuildings } from './buildings.js';
import { makeCar, CARS } from './car.js';
import { lightScene, groundMaterial, makeSea, plantScenery, grassBlades } from './look.js';
import { loadRoadTextures } from '/game/roads.js';
import { loadStoneTextures } from '/game/stone.js';
import { loadGrassAssets, bakeLawn } from '/game/grass.js';
import { loadLampAssets } from '/game/lamps.js';
import { loadSidewalkTextures } from '/game/sidewalks.js';
import { useSceneEnv } from '/game/carkit.js';

const status = (t) => { document.getElementById('loading').textContent = t; };

const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 30000);
const light = lightScene(renderer, scene);
useSceneEnv?.();                                   // the cars' chrome mirrors the real sky

status('Loading Isla Roja’s textures…');
const [world] = await Promise.all([loadTerrain(), loadRoadTextures(), loadStoneTextures(), loadGrassAssets(), loadLampAssets(), loadSidewalkTextures()]);
bakeLawn(renderer);

status('Laying the ground…');
world.ground.material = groundMaterial();
world.ground.castShadow = true;
scene.add(world.ground);
const sea = makeSea();
scene.add(sea.group);

status('Paving the roads…');
const roads = await buildRoads(world);
scene.add(roads.mesh);

status('Raising the houses…');
const houses = await buildBuildings(world);
if (houses) scene.add(houses.mesh);

// open ground: not on a road or its sidewalks, not under a house, not at the airport (for the trees and the grass blades)
const OPEN = (() => {
  const S = 2, W = Math.ceil(world.width / S), D = Math.ceil(world.depth / S), x0 = -world.width / 2, z0 = -world.depth / 2;
  const road = new Uint8Array(W * D), house = new Uint8Array(W * D);
  const mark = (arr, x, z, r, v = 1) => {
    for (let i = Math.floor((x - r - x0) / S); i <= Math.floor((x + r - x0) / S); i++) for (let j = Math.floor((z - r - z0) / S); j <= Math.floor((z + r - z0) / S); j++) {
      if (i < 0 || j < 0 || i >= W || j >= D) continue;
      const cx = x0 + (i + 0.5) * S, cz = z0 + (j + 0.5) * S;
      if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r) arr[j * W + i] = Math.max(arr[j * W + i], v);
    }
  };
  for (const l of roads.lines) for (const [x, z] of l.pts) { mark(road, x, z, l.hw + SIDEWALK + 1, 2); mark(road, x, z, l.hw + SIDEWALK + (l.kind === 'main' ? 8 : 3), 1); }
  for (const [x, z, , w, d] of houses ? houses.list : []) mark(house, x, z, Math.hypot(w, d) / 2 + 2.5, 1);
  // gardens: near houses; the shore: low ground near the sea
  const gardens = new Uint8Array(W * D);
  for (const [x, z, , w, d] of houses ? houses.list : []) mark(gardens, x, z, Math.hypot(w, d) / 2 + 30, 1);
  const airport = world.meta.airportHeight;
  return (x, z) => {
    const i = Math.floor((x - x0) / S), j = Math.floor((z - z0) / S);
    if (i < 0 || j < 0 || i >= W || j >= D) return null;
    const k = j * W + i, y = world.heightAt(x, z);
    if (road[k] === 2 || house[k]) return null;
    if (Math.abs(y - airport) < 0.25) return null;             // the airfield stays clear
    return { roadside: road[k] === 1, garden: gardens[k] === 1, shore: y < 6 };
  };
})();

status('Planting the trees…');
const trees = plantScenery(scene, world, OPEN);
scene.add(trees.group);
const grass = grassBlades(scene, world, OPEN);

// layer switches
const layers = document.getElementById('layers');
for (const [name, obj] of [['Roads', roads.mesh], ['Houses', houses && houses.mesh], ['Trees', trees.group]]) {
  if (!obj) continue;
  const label = document.createElement('label');
  label.innerHTML = `<input type="checkbox" checked> ${name}`;
  label.firstChild.addEventListener('change', (e) => { obj.visible = e.target.checked; });
  layers.appendChild(label);
}

camera.position.set(0, 2300, 2500);
const hud = document.getElementById('hud');
const help = document.getElementById('help');
const readout = document.getElementById('readout');
const buttons = [...document.querySelectorAll('#modes button')];

const controls = makeControls(camera, renderer.domElement, world.heightAt, (mode, text) => {
  help.textContent = text;
  buttons.forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
});
controls.orbit.target.set(0, 0, 0);
const car = makeCar(scene, world, roads.lines, houses ? houses.list : []);
controls.attachCar(car);
help.textContent = controls.help.orbit;
buttons[0].classList.add('on');
buttons.forEach((b) => b.addEventListener('click', () => controls.setMode(b.dataset.mode)));

// the car picker
const picker = document.getElementById('carpick');
for (const [k, c] of Object.entries(CARS)) picker.add(new Option(c.label, k));
picker.value = car.model;
picker.addEventListener('change', () => { car.setModel(picker.value); picker.blur(); });
addEventListener('keydown', (e) => {
  if (e.code !== 'KeyV' || e.target.tagName === 'SELECT') return;
  const keys = Object.keys(CARS); picker.value = keys[(keys.indexOf(car.model) + 1) % keys.length]; car.setModel(picker.value);
});

document.getElementById('loading').remove();
hud.hidden = false;

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const clock = new THREE.Clock();
const focus = new THREE.Vector3(), fwd = new THREE.Vector3();
let t = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  controls.update(dt);
  // the shadows' reach: what is in front of the camera, as far as the camera is up
  const above = Math.max(4, camera.position.y - world.heightAt(camera.position.x, camera.position.z));
  if (controls.mode === 'orbit') focus.copy(controls.orbit.target);
  else { camera.getWorldDirection(fwd); focus.copy(camera.position).addScaledVector(fwd.setY(0).normalize(), Math.min(above * 3, 150)); }
  light.update(camera, focus, controls.mode === 'orbit' ? camera.position.distanceTo(focus) * 0.9 : above * 6 + 110);
  sea.update(dt);
  trees.update(dt, camera);
  grass.update(dt, camera, controls.mode === 'drive' ? [[car.group.position.x, car.group.position.z, 1.6]] : []);
  roads.lamps.update(dt, camera);
  renderer.render(scene, camera);
  if ((t += dt) > 0.15) {
    t = 0;
    const p = camera.position, g = world.heightAt(p.x, p.z);
    if (controls.mode === 'drive') {
      readout.textContent = `${car.speedKmh.toFixed(0)} km/h · height ${car.group.position.y.toFixed(0)} m`
        + (car.inSea ? ' · in the sea: press R' : '');
    } else {
      readout.textContent = `x ${p.x.toFixed(0)} m · z ${p.z.toFixed(0)} m · ground ${g.toFixed(1)} m · eye ${(p.y - Math.max(g, 0)).toFixed(1)} m`
        + (controls.mode === 'fly' ? ` · speed ${controls.flySpeed.toFixed(0)} m/s` : '');
    }
  }
});

window.__map = { scene, camera, world, controls, roads, houses, car, trees, light, ROAD_WIDTH };
