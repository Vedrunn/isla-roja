// The phone. Click the mouse wheel (MB3) and a phone rises into view; click it again (or press Backspace on the home screen) to put it away.
// It has nine apps like the one in GTA V. One of them works: Vehicles, which delivers a car right next to you, wherever you stand.
//
//   mouse           moves the little cursor on the phone (the camera stops while the phone is out); left click picks, right click goes back
//   arrows / Enter  the same with the keyboard (Backspace = back, left / right change the paint)
//   mouse wheel     scrolls the list
//
// The game keeps running behind it (as in GTA), so you can keep walking with W A S D while you look for a car.
// Everything is built here: the CSS, the pop-up animation, the car pictures (each car is rendered once, small, by its own renderer) and the delivery.
import * as THREE from 'three';
import { Car, MODELS } from './car.js';
import { circleContacts } from './world.js';
import { ground } from './ground.js';
import { clamp, angleWrap } from './util.js';

// ---------------------------------------------------------------- what the phone offers
const GARAGE = [
  { id: 'taxi',     tag: 'TAXI',        note: 'Yellow cab. Built like a safe.' },
  { id: 'sedan',    tag: 'SEDAN',       note: 'Four doors and a lot of chrome.' },
  { id: 'coupe',    tag: 'COUPÉ',       note: 'Hardtop. Smooth and quick enough.' },
  { id: 'cabrio',   tag: 'CONVERTIBLE', note: 'Roof down, elbow out.' },
  { id: 'muscle',   tag: 'MUSCLE',      note: 'Loud, fast, and a handful.' },
  { id: 'roadster', tag: 'MOTORBIKE',   note: 'Light and nimble through traffic.' },
  { id: 'chopper',  tag: 'CHOPPER',     note: 'Long forks. Wheelie with CTRL.' },
];
const STAT = (s) => ({ SPEED: clamp((s.top - 30) / 28, 0.1, 1), ACCEL: clamp((s.torque / s.mass - 0.18) / 0.2, 0.1, 1), HANDLING: clamp((s.latMax - 7) / 4.5, 0.1, 1) });
const MAX_DELIVERED = 3; // the oldest delivered car is taken away when you ask for a fourth

const ICON = {
  mail: '<rect x="11" y="18" width="42" height="29" rx="3" fill="#fff"/><path d="M12 21 32 36 52 21" fill="none" stroke="#e4793a" stroke-width="3.2" stroke-linejoin="round"/>',
  chat: '<ellipse cx="32" cy="29" rx="21" ry="15" fill="#fff"/><path d="M17 38 13 52 29 43z" fill="#fff"/>',
  book: '<circle cx="32" cy="24" r="9.5" fill="#3d1f12"/><path d="M13 53c0-13 8-19 19-19s19 6 19 19z" fill="#3d1f12"/>',
  crowd: '<circle cx="32" cy="32" r="23" fill="none" stroke="#fff" stroke-width="3"/><circle cx="32" cy="25" r="7" fill="#fff"/><path d="M19 47c1-9 6-14 13-14s12 5 13 14z" fill="#fff"/><circle cx="20.5" cy="29" r="4" fill="#cfe0ff"/><circle cx="43.5" cy="29" r="4" fill="#cfe0ff"/>',
  car: '<path d="M6 41v-8q0-3 4-4l9-2 6-8q1-1 3-1h13q2 0 4 2l5 7 5 2q4 1 4 4v8z" fill="#fff"/><path d="M24 27l4-6h7v6zM38 27v-6h4l4 6z" fill="#e4793a"/><circle cx="18" cy="42" r="6.5" fill="#d65a1a" stroke="#fff" stroke-width="3"/><circle cx="47" cy="42" r="6.5" fill="#d65a1a" stroke="#fff" stroke-width="3"/>',
  gear: '<circle cx="32" cy="32" r="17" fill="none" stroke="#1f2225" stroke-width="9" stroke-dasharray="6.2 5.2"/><circle cx="32" cy="32" r="15" fill="#1f2225"/><circle cx="32" cy="32" r="6.5" fill="#9aa2a7"/>',
  cam: '<rect x="8" y="21" width="48" height="29" rx="4" fill="#5c4a2a"/><rect x="14" y="14" width="11" height="8" rx="1.5" fill="#2b2418"/><circle cx="32" cy="35.500" r="12" fill="#b8bec2" stroke="#2b2418" stroke-width="3"/><circle cx="32" cy="35.500" r="5.500" fill="#1a2740"/>',
  globe: '<circle cx="29" cy="30" r="18" fill="none" stroke="#fff" stroke-width="3"/><path d="M11 30h36M29 12c-9 8-9 28 0 36M29 12c9 8 9 28 0 36" stroke="#fff" stroke-width="2.500" fill="none"/><path d="M36 33l17 9-8 2-4 8z" fill="#fff" stroke="#1d3d73" stroke-width="2" stroke-linejoin="round"/>',
  eye: '<path d="M32 11 55 51H9z" fill="#c8102e"/><ellipse cx="32" cy="39" rx="12" ry="7.500" fill="#fff"/><circle cx="32" cy="39" r="4.500" fill="#14090a"/>',
};
const APPS = [
  { name: 'Mail',     icon: 'mail',  c: ['#f6a05a', '#d9632b'], empty: 'NO NEW MAIL' },
  { name: 'Messages', icon: 'chat',  c: ['#4fc851', '#1f8f2a'], empty: 'NO NEW MESSAGES' },
  { name: 'Contacts', icon: 'book',  c: ['#9a6a3c', '#5e3a1b'], empty: 'NO CONTACTS YET' },
  { name: 'Friends',  icon: 'crowd', c: ['#3fa0ec', '#1558b0'], empty: 'NOBODY ONLINE' },
  { name: 'Vehicles', icon: 'car',   c: ['#f8a652', '#e0661c'] },
  { name: 'Settings', icon: 'gear',  c: ['#a4abb0', '#5a6065'], empty: 'NOTHING TO CHANGE' },
  { name: 'Camera',   icon: 'cam',   c: ['#f4cf55', '#d99a1a'], empty: 'THE CAMERA IS BROKEN' },
  { name: 'Internet', icon: 'globe', c: ['#46a8f0', '#1a5cb8'], empty: 'NO SIGNAL FROM HAVANA' },
  { name: 'Intel',    icon: 'eye',   c: ['#3a3a3e', '#0e0e10'], empty: 'NO FILES ON YOU. YET.' },
];
const SVG = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 64 64">${ICON[k]}</svg>`;
const KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'NumpadEnter', 'Backspace', 'Tab']);

// ---------------------------------------------------------------- look
const CSS = `
#phone { position: fixed; right: max(2.2vw, 16px); bottom: max(1.4vh, 8px); width: 300px; height: 612px; z-index: 6; pointer-events: none; transform-origin: 100% 100%; transform: scale(var(--k, 1)); }
#phone::before { content: ''; position: fixed; inset: 0; z-index: -1; pointer-events: none; opacity: 0; transition: opacity .5s;
  background: radial-gradient(ellipse 60% 75% at 82% 62%, rgba(10,6,22,.55), transparent 70%); }
#phone.in::before { opacity: 1; } #phone.out::before { opacity: 0; transition-duration: .25s; }
.ph-slide { position: absolute; inset: 0; transform-origin: 70% 100%; }
#phone.in .ph-slide { animation: phIn .8s cubic-bezier(.22,.8,.26,1) both; }
#phone.out .ph-slide { animation: phOut .36s cubic-bezier(.55,0,.85,.45) both; }
@keyframes phIn {
  0%   { transform: perspective(900px) translateY(108%) rotateZ(11deg) rotateX(34deg) scale(.88); opacity: 0; }
  10%  { opacity: 1; }
  52%  { transform: perspective(900px) translateY(-4.5%) rotateZ(-2.6deg) rotateX(-4deg) scale(1.02); }
  72%  { transform: perspective(900px) translateY(1.6%) rotateZ(1deg) rotateX(1.2deg) scale(.997); }
  100% { transform: perspective(900px) translateY(0) rotateZ(0) rotateX(0) scale(1); opacity: 1; }
}
@keyframes phOut {
  0%   { transform: perspective(900px) translateY(0) rotateZ(0) rotateX(0); opacity: 1; }
  100% { transform: perspective(900px) translateY(112%) rotateZ(8deg) rotateX(26deg) scale(.9); opacity: 0; }
}
.ph-tilt { position: absolute; inset: 0; transition: transform .18s ease-out; transform: perspective(1000px) rotateY(var(--ry, 0deg)) rotateX(var(--rx, 0deg)); }
.ph-sway { position: absolute; inset: 0; animation: phSway 5s ease-in-out .9s infinite; }
@keyframes phSway { 0%, 100% { transform: translate(0, 0) rotate(0); } 33% { transform: translate(-2px, -3px) rotate(-.35deg); } 66% { transform: translate(2px, 1px) rotate(.3deg); } }

.ph-body { position: absolute; inset: 0; border-radius: 46px; pointer-events: none; color: #fff; user-select: none;
  background: linear-gradient(155deg, #34508a 0%, #213766 38%, #14224a 100%);
  box-shadow: inset 0 0 0 2px #0b1430, inset 0 0 0 4px rgba(120,150,215,.55), inset 0 8px 14px rgba(190,210,255,.18), 0 30px 60px rgba(0,0,0,.65), 0 8px 18px rgba(0,0,0,.5); }
#phone.open .ph-body { pointer-events: auto; }
.ph-body::after { content: ''; position: absolute; left: -3px; top: 150px; width: 4px; height: 56px; border-radius: 3px 0 0 3px; background: #0f1a38; box-shadow: 0 74px 0 #0f1a38; } /* side buttons */
.ph-top { position: absolute; left: 0; right: 0; top: 0; height: 66px; text-align: center; }
.ph-top .slot { position: absolute; left: 50%; top: 20px; width: 62px; height: 7px; margin-left: -31px; border-radius: 5px; background: #05080f; box-shadow: inset 0 1px 2px #000, 0 1px 0 rgba(255,255,255,.12); }
.ph-top .lens { position: absolute; left: 50%; top: 18px; margin-left: 52px; width: 11px; height: 11px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #4a6aa8, #070b16 60%); box-shadow: 0 0 0 2px #0a1128; }
.ph-top .brand { position: absolute; left: 0; right: 0; top: 36px; font: 700 20px/1 var(--display); letter-spacing: .5px; color: #cbd3e4; text-shadow: 0 1px 0 #000; opacity: .92; }
.ph-top .brand i { display: inline-block; width: 12px; height: 12px; border-radius: 50% 50% 45% 45%; background: #b4bccd; margin-right: 4px; vertical-align: -1px; box-shadow: 0 -4px 0 -3px #b4bccd; }

.ph-glass { position: absolute; left: 14px; right: 14px; top: 66px; height: 462px; background: #000; border-radius: 6px; overflow: hidden; box-shadow: 0 0 0 2px #060a16; }
#phone.in .ph-glass { animation: phWake .7s ease-out .42s both; }
@keyframes phWake { 0% { filter: brightness(0); } 30% { filter: brightness(2.2) saturate(.3); } 100% { filter: none; } }
.ph-glass::after { content: ''; position: absolute; inset: 0; pointer-events: none; z-index: 9; background: linear-gradient(118deg, rgba(255,255,255,.16) 0%, rgba(255,255,255,.05) 34%, transparent 35%); }
#phone.in .ph-glass::before { content: ''; position: absolute; inset: 0; z-index: 10; pointer-events: none; background: linear-gradient(105deg, transparent 35%, rgba(255,255,255,.5) 50%, transparent 65%); transform: translateX(-120%); animation: phSweep .7s ease-out .8s both; }
@keyframes phSweep { to { transform: translateX(120%); } }

.ph-status { height: 26px; display: flex; align-items: center; padding: 0 10px; gap: 7px; font: 600 15px/1 var(--display); color: #fff; background: #000; }
.ph-status svg { height: 15px; fill: #fff; } .ph-status .gap { flex: 1; text-align: center; }
.ph-title { height: 36px; line-height: 36px; text-align: center; font: 400 25px/36px var(--display); color: #f4f8ff; letter-spacing: .3px; text-shadow: 0 1px 1px rgba(0,0,0,.35);
  background: linear-gradient(180deg, #86a7df 0%, #6a8cc8 45%, #4e72b4 46%, #6486c4 100%); border-bottom: 1px solid rgba(0,0,20,.5); }
.ph-app { position: absolute; left: 0; right: 0; top: 62px; bottom: 40px; overflow: hidden; background:
  repeating-linear-gradient(0deg, rgba(255,255,255,.05) 0 10px, transparent 10px 36px), repeating-linear-gradient(90deg, rgba(255,255,255,.035) 0 14px, transparent 14px 44px),
  radial-gradient(ellipse at 50% 28%, #7a32c4 0%, #3b1585 55%, #160737 100%); }
.ph-soft { position: absolute; left: 0; right: 0; bottom: 0; height: 40px; display: flex; background: linear-gradient(180deg, #25252b, #0b0b0f); border-top: 2px solid #3a3a42; }
.ph-soft div { flex: 1; display: flex; align-items: center; justify-content: center; border-left: 1px solid #2c2c33; cursor: pointer; transition: background .12s; }
.ph-soft div:first-child { border-left: 0; cursor: default; }
.ph-soft div svg { height: 24px; width: 24px; } .ph-soft div.hot { background: rgba(120,160,255,.22); }
.ph-soft .plus svg { fill: #36a9ff; filter: drop-shadow(0 0 4px rgba(54,169,255,.7)); } .ph-soft .back svg { fill: #e8343a; filter: drop-shadow(0 0 4px rgba(232,52,58,.6)); }

.ph-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 22px 10px; padding: 24px 22px 0; }
.ph-ic { position: relative; width: 64px; height: 64px; margin: 0 auto; border-radius: 14px; background: linear-gradient(180deg, var(--c1), var(--c2)); box-shadow: 0 2px 5px rgba(0,0,0,.6), inset 0 0 0 1px rgba(255,255,255,.25); transition: transform .14s cubic-bezier(.3,1.6,.5,1), box-shadow .14s; cursor: pointer; }
.ph-ic::after { content: ''; position: absolute; inset: 0; border-radius: 14px; background: linear-gradient(180deg, rgba(255,255,255,.38), rgba(255,255,255,0) 52%); pointer-events: none; }
.ph-ic svg { position: absolute; inset: 7px; width: 50px; height: 50px; }
.ph-ic.on { transform: scale(1.2); box-shadow: 0 0 0 2px #f3d9ff, 0 0 14px 2px rgba(220,170,255,.75), 0 6px 10px rgba(0,0,0,.6); z-index: 2; }
.ph-ic .badge { position: absolute; right: -8px; top: -8px; min-width: 22px; height: 22px; border-radius: 11px; background: #e41b2a; border: 2px solid #fff; font: 700 14px/18px var(--display); text-align: center; z-index: 3; box-shadow: 0 1px 3px rgba(0,0,0,.6); }
.ph-hint { position: absolute; left: 0; right: 0; bottom: 8px; text-align: center; font: 12px/1 var(--type); color: rgba(235,225,255,.62); letter-spacing: .5px; }

.ph-card { margin: 8px 10px 0; border-radius: 6px; background: linear-gradient(180deg, rgba(16,6,40,.82), rgba(24,10,56,.9)); border: 1px solid rgba(160,130,255,.4); box-shadow: 0 2px 8px rgba(0,0,0,.5); overflow: hidden; }
.ph-pic { height: 106px; display: flex; align-items: center; justify-content: center; background: radial-gradient(ellipse at 50% 85%, rgba(255,210,150,.3), rgba(0,0,0,0) 65%), linear-gradient(180deg, #4a2292, #271055); }
.ph-pic img { height: 100%; image-rendering: auto; filter: drop-shadow(0 3px 4px rgba(0,0,0,.45)); animation: phPop .3s cubic-bezier(.3,1.5,.5,1); } .ph-pic svg { height: 52px; width: 80px; opacity: .85; }
@keyframes phPop { from { transform: scale(.85) translateX(8px); opacity: .2; } }
.ph-cname { display: flex; align-items: baseline; justify-content: space-between; padding: 6px 10px 0; } .ph-cname b { font: 600 18px/1 var(--display); letter-spacing: 1px; } .ph-cname small { font: 11px/1 var(--type); opacity: .7; }
.ph-note { padding: 3px 10px 0; font: 12px/1.2 var(--type); color: #e3d6ff; opacity: .78; height: 16px; white-space: nowrap; overflow: hidden; }
.ph-stats { display: flex; gap: 8px; padding: 6px 10px 0; } .ph-stats div { flex: 1; } .ph-stats i { display: block; font: 600 9px/1 var(--display); letter-spacing: 1.5px; opacity: .75; font-style: normal; margin-bottom: 3px; }
.ph-stats u { display: block; height: 5px; background: rgba(255,255,255,.14); } .ph-stats s { display: block; height: 100%; background: linear-gradient(90deg, #ffb347, #ffe08a); }
.ph-cols { display: flex; align-items: center; justify-content: center; gap: 6px; height: 28px; }
.ph-cols em { width: 22px; height: 20px; line-height: 20px; text-align: center; font-style: normal; font-size: 12px; cursor: pointer; border-radius: 3px; color: #cdb8ff; } .ph-cols em.hot { background: rgba(255,255,255,.18); color: #fff; }
.ph-cols span { width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(255,255,255,.25); cursor: pointer; background: linear-gradient(135deg, var(--a) 0 52%, var(--b) 52%); transition: transform .12s; }
.ph-cols span.on { border-color: #fff; transform: scale(1.3); box-shadow: 0 0 6px rgba(255,255,255,.6); }
.ph-list { margin: 6px 10px 0; } .ph-row { display: flex; align-items: center; justify-content: space-between; height: 31px; padding: 0 10px; font: 500 15px/1 var(--display); letter-spacing: .6px; border-bottom: 1px solid rgba(255,255,255,.1); background: rgba(12,4,32,.55); cursor: pointer; }
.ph-row small { font: 10px/1 var(--type); opacity: .6; letter-spacing: .5px; }
.ph-row.on { background: linear-gradient(90deg, #f4a14c, #e0661c); color: #fff; text-shadow: 0 1px 0 rgba(0,0,0,.35); } .ph-row.on small { opacity: .95; }
.ph-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; gap: 14px; padding: 0 20px; text-align: center; font: 500 18px/1.2 var(--display); letter-spacing: 1px; color: #e8dcff; }
.ph-empty .ph-ic { transform: scale(1.3); cursor: default; }
.ph-msg { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 0 22px; text-align: center; background: rgba(12,4,34,.9);
  font: 500 19px/1.25 var(--display); letter-spacing: 1px; animation: phFade .15s; } .ph-msg small { font: 12px/1.3 var(--type); opacity: .75; letter-spacing: 0; }
.ph-msg.err { color: #ff9a8a; } @keyframes phFade { from { opacity: 0; } }
.ph-dots { display: flex; gap: 8px; } .ph-dots i { width: 10px; height: 10px; border-radius: 50%; background: #ffb347; animation: phDot .9s infinite; } .ph-dots i:nth-child(2) { animation-delay: .15s; } .ph-dots i:nth-child(3) { animation-delay: .3s; }
@keyframes phDot { 0%, 100% { transform: translateY(0); opacity: .35; } 40% { transform: translateY(-7px); opacity: 1; } }
.ph-ok { width: 54px; height: 54px; border-radius: 50%; border: 3px solid #7ee787; display: flex; align-items: center; justify-content: center; animation: phPop .35s cubic-bezier(.3,1.6,.5,1); } .ph-ok svg { width: 30px; fill: none; stroke: #7ee787; stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; }

.ph-keys { position: absolute; left: 14px; right: 14px; bottom: 0; height: 84px; display: flex; align-items: center; justify-content: space-around; }
.ph-keys div { width: 64px; height: 56px; display: flex; align-items: center; justify-content: center; cursor: pointer; border-radius: 12px; transition: background .12s, transform .1s; } .ph-keys div.hot { background: rgba(255,255,255,.12); transform: scale(1.06); }
.ph-keys svg { height: 26px; fill: #b8bfd0; } .ph-keys .key-fruit svg { height: 30px; fill: #9ea6b8; }
#ph-cursor { position: fixed; left: 0; top: 0; width: 22px; height: 22px; margin: -11px 0 0 -11px; z-index: 7; pointer-events: none; border-radius: 50%; border: 2px solid #fff; background: rgba(255,255,255,.28); box-shadow: 0 0 0 1px rgba(0,0,0,.55), 0 0 10px rgba(255,255,255,.55); }
#ph-cursor.down { transform: scale(.7); background: rgba(255,255,255,.7); }
@media (prefers-reduced-motion: reduce) { .ph-sway { animation: none; } }
`;

// ---------------------------------------------------------------- the picture of each car
/** Renders every car once, small, with a renderer of its own (a second WebGL context), so it never touches the game's own pipeline. */
class Pictures {
  constructor() { this.cache = new Map(); this.queue = []; this.busy = false; this.dead = false; this.onReady = null; }
  key(model, c1) { return `${model}|${c1}`; }
  get(model, colors) {
    const k = this.key(model, colors[0]), hit = this.cache.get(k);
    if (hit || this.dead) return hit || null;
    if (!this.queue.some((q) => q.k === k)) { this.queue.push({ k, model, colors }); this.pump(); }
    return null;
  }
  pump() {
    if (this.busy || !this.queue.length) return;
    this.busy = true;
    requestAnimationFrame(() => {
      const job = this.queue.shift();
      try { this.cache.set(job.k, this.render(job.model, job.colors)); } catch (err) { console.warn('phone: car picture failed', err); this.dead = true; this.queue.length = 0; }
      this.busy = false; this.onReady?.(); this.pump();
    });
  }
  setup() {
    if (this.r) return;
    const r = (this.r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(1); r.setSize(480, 240, false); r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
    const s = (this.scene = new THREE.Scene());
    s.add(new THREE.HemisphereLight('#fff1d6', '#7a6650', 1.5));
    const sun = new THREE.DirectionalLight('#ffe2b4', 2.9); sun.position.set(-6, 9, 7); s.add(sun);
    const rim = new THREE.DirectionalLight('#9ab8ff', 1.1); rim.position.set(7, 3, -6); s.add(rim);
    this.cam = new THREE.PerspectiveCamera(26, 2, 0.1, 100);
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    this.shadow.position.y = 0.01; s.add(this.shadow);
  }
  render(model, colors) {
    this.setup();
    const { r, scene, cam, shadow } = this, car = new Car(scene, { model, colors });
    car.syncMesh(0); // hides the driver's seat
    const box = new THREE.Box3().setFromObject(car.group), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    shadow.scale.set(size.x * 1.7, 1, size.z * 1.35); shadow.position.x = mid.x; shadow.position.z = mid.z;
    const rad = Math.hypot(size.x, size.z) * 0.5 + size.y * 0.3, dist = (rad / Math.tan((cam.fov * Math.PI) / 360)) * 0.62; // the frame is twice as wide as it is tall, so the car can fill it
    const dir = new THREE.Vector3(-0.66, 0.27, 0.72).normalize();
    cam.position.copy(mid).addScaledVector(dir, dist); cam.lookAt(mid.x, mid.y - size.y * 0.06, mid.z);
    r.render(scene, cam);
    const url = r.domElement.toDataURL('image/png');
    scene.remove(car.group);
    return url;
  }
}

// ---------------------------------------------------------------- the phone itself
export class Phone {
  constructor(g) {
    this.g = g; this.open = false; this.view = 'home'; this.sel = 4; this.car = 0; this.col = GARAGE.map(() => 0);
    this.job = null; this.msg = null; this.msgT = 0; this.spawned = []; this.fx = []; this.hot = null; this.t = 0; this.clockT = 0; this.hideTimer = 0;
    this.pics = new Pictures(); this.pics.onReady = () => { if (this.open && this.view === 'cars') this.render(); };
    this.cx = innerWidth * 0.8; this.cy = innerHeight * 0.55;
    this.build(); this.listen(); this.fit();
  }

  // ---------------------------------------------------------------- DOM
  build() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    const el = (this.el = document.createElement('div')); el.id = 'phone'; el.className = 'hidden';
    el.innerHTML = `<div class="ph-slide"><div class="ph-tilt"><div class="ph-sway"><div class="ph-body">
      <div class="ph-top"><div class="slot"></div><div class="lens"></div><div class="brand"><i></i>iFruta</div></div>
      <div class="ph-glass">
        <div class="ph-status">
          <svg viewBox="0 0 20 15"><rect x="0" y="10" width="3.500" height="5"/><rect x="5.500" y="7" width="3.500" height="8"/><rect x="11" y="4" width="3.500" height="11"/><rect x="16.500" y="0" width="3.500" height="15"/></svg>
          <svg viewBox="0 0 24 15"><path d="M1 8C5 2 12 2 17 5c2-1 4-1 6 0-1 4-5 7-10 7-5 0-9-1-12-4z"/></svg>
          <span class="day">Wed</span><span class="gap"><span class="clock">09:00</span></span>
          <svg viewBox="0 0 26 14"><path d="M2 1h19a2 2 0 0 1 2 2v1h2v6h-2v1a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2zm1 2v8h18V3z"/></svg>
        </div>
        <div class="ph-title">Home</div>
        <div class="ph-app"></div>
        <div class="ph-soft"><div></div><div class="plus" data-a="soft:ok"><svg viewBox="0 0 24 24"><path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z"/></svg></div><div class="back" data-a="soft:back"><svg viewBox="0 0 24 24"><path d="M10 3 2 11l8 8v-5c6 0 9 2 12 7-1-8-5-13-12-14z"/></svg></div></div>
      </div>
      <div class="ph-keys">
        <div data-a="key:search"><svg viewBox="0 0 24 24"><path d="M10 2a8 8 0 0 1 6.300 12.900l5.700 5.700-2.100 2.100-5.700-5.700A8 8 0 1 1 10 2zm0 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/></svg></div>
        <div class="key-fruit" data-a="key:home"><svg viewBox="0 0 24 24"><path d="M12 7c-5-3-9 0-9 6 0 5 3 9 6 9 1.500 0 2-.8 3-.8s1.500.8 3 .8c3 0 6-4 6-9 0-6-4-9-9-6z"/><path d="M12 7c0-3 1-5 4-6-.2 3-1.200 5-4 6z"/></svg></div>
        <div data-a="key:back"><svg viewBox="0 0 24 24"><path d="M10 4 2 12l8 8v-5h12V9H10z"/></svg></div>
      </div>
    </div></div></div></div>`;
    document.body.append(el);
    this.cur = document.createElement('div'); this.cur.id = 'ph-cursor'; this.cur.className = 'hidden'; document.body.append(this.cur);
    const q = (s) => el.querySelector(s);
    Object.assign(this, { body: q('.ph-body'), app: q('.ph-app'), title: q('.ph-title'), day: q('.day'), clock: q('.clock'), tilt: q('.ph-tilt'), glass: q('.ph-glass') });
  }
  fit() { this.el.style.setProperty('--k', Math.min(0.85, Math.max(0.5, (innerHeight * 0.64) / 640)).toFixed(3)); }

  // ---------------------------------------------------------------- input
  listen() {
    addEventListener('resize', () => this.fit());
    // MB3 (the wheel button) is never counted as a game key, so the phone listens for it itself, before anything else does.
    addEventListener('mousedown', (e) => {
      if (e.button === 1) { e.preventDefault(); this.toggle(); return; }
      if (!this.open || (e.button !== 0 && e.button !== 2)) return;
      e.preventDefault(); e.stopImmediatePropagation(); // the click belongs to the phone, not to the gun
      this.cur.classList.add('down');
      if (e.button === 0) this.click(); else this.back();
    }, true);
    addEventListener('mouseup', () => this.cur.classList.remove('down'), true);
    addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
    addEventListener('mousemove', (e) => {
      if (!this.open) return;
      if (document.pointerLockElement) { this.cx += e.movementX; this.cy += e.movementY; } else { this.cx = e.clientX; this.cy = e.clientY; }
      this.moveCursor();
    }, true);
    addEventListener('wheel', (e) => { if (this.open && e.deltaY) this.step(Math.sign(e.deltaY)); }, { passive: true });
    addEventListener('keydown', (e) => {
      if (!this.open || !KEYS.has(e.code)) return;
      e.preventDefault(); e.stopImmediatePropagation(); // arrows and Enter drive the phone, not the car
      if (e.repeat && (e.code === 'Enter' || e.code === 'Backspace' || e.code === 'Tab')) return;
      this.key(e.code);
    }, true);
  }
  moveCursor() {
    const r = this.el.getBoundingClientRect(), m = 6; // the frame never moves, the slide inside it does
    this.cx = clamp(this.cx, r.left + m, r.right - m); this.cy = clamp(this.cy, r.top + m, r.bottom - m);
    this.cur.style.transform = `translate(${this.cx}px, ${this.cy}px)`;
    // the phone leans a little towards the cursor, like a phone in a hand
    const nx = (this.cx - (r.left + r.width / 2)) / (r.width / 2), ny = (this.cy - (r.top + r.height / 2)) / (r.height / 2);
    this.tilt.style.setProperty('--ry', `${(nx * 5).toFixed(2)}deg`); this.tilt.style.setProperty('--rx', `${(-ny * 4).toFixed(2)}deg`);
    const t = document.elementFromPoint(this.cx, this.cy)?.closest?.('[data-a]');
    const a = t ? t.dataset.a : null;
    if (a !== this.hot) { this.hot = a; this.hover(a); }
  }
  hover(a) {
    for (const n of this.el.querySelectorAll('.hot')) n.classList.remove('hot');
    if (!a) return;
    this.el.querySelector(`[data-a="${a}"]`)?.classList.add('hot');
    if (this.job || this.msg) return;
    const [k, v] = a.split(':'), n = Number(v);
    if (k === 'icon' && this.view === 'home' && n !== this.sel) { this.sel = n; this.blip(1250, 0.03, 0.03); this.render(); }
    if (k === 'row' && this.view === 'cars' && n !== this.car) { this.car = n; this.blip(1250, 0.03, 0.03); this.render(); }
  }

  key(k) {
    if (this.job) return;
    if (this.msg) { this.msg = null; this.render(); return; }
    if (k === 'Tab') return;
    if (k === 'Backspace') return this.back();
    if (k === 'Enter' || k === 'NumpadEnter') return this.ok();
    if (this.view === 'home') {
      const c = this.sel % 3, r = Math.floor(this.sel / 3);
      const n = k === 'ArrowLeft' ? (c > 0 ? this.sel - 1 : this.sel) : k === 'ArrowRight' ? (c < 2 ? this.sel + 1 : this.sel) : k === 'ArrowUp' ? (r > 0 ? this.sel - 3 : this.sel) : (r < 2 ? this.sel + 3 : this.sel);
      if (n !== this.sel) { this.sel = n; this.blip(1250, 0.03, 0.04); this.render(); }
    } else if (this.view === 'cars') {
      if (k === 'ArrowUp') this.step(-1); else if (k === 'ArrowDown') this.step(1);
      else this.paint(k === 'ArrowRight' ? 1 : -1);
    }
  }
  /** Mouse wheel and Up / Down: the next or previous thing in the list. */
  step(d) {
    if (this.job || this.msg) return;
    if (this.view === 'cars') { this.car = (this.car + d + GARAGE.length) % GARAGE.length; this.blip(1250, 0.03, 0.04); this.render(); }
    else if (this.view === 'home') { this.sel = clamp(this.sel + d, 0, APPS.length - 1); this.blip(1250, 0.03, 0.04); this.render(); }
  }
  paint(d) {
    const n = MODELS[GARAGE[this.car].id].colors.length; if (n < 2) return;
    this.col[this.car] = (this.col[this.car] + d + n) % n; this.blip(1500, 0.03, 0.04); this.render();
  }
  click() {
    const t = document.elementFromPoint(this.cx, this.cy)?.closest?.('[data-a]'); if (!t) return;
    if (this.msg && !this.job) { this.msg = null; this.render(); return; }
    if (this.job) return;
    const [k, v] = t.dataset.a.split(':'), n = Number(v);
    if (k === 'icon') { this.sel = n; this.ok(); }
    else if (k === 'row') { if (n === this.car) this.ok(); else { this.car = n; this.blip(1250, 0.03, 0.04); this.render(); } }
    else if (k === 'color') { this.col[this.car] = n; this.blip(1500, 0.03, 0.04); this.render(); }
    else if (k === 'cprev') this.paint(-1);
    else if (k === 'cnext') this.paint(1);
    else if (k === 'soft' && v === 'ok') this.ok();
    else if ((k === 'soft' && v === 'back') || (k === 'key' && v === 'back')) this.back();
    else if (k === 'key' && v === 'home') { this.view = 'home'; this.blip(900, 0.05, 0.05); this.render(); }
  }
  /** The "+" button, Enter and a click on an icon. */
  ok() {
    if (this.job) return;
    if (this.view === 'home') { this.view = APPS[this.sel].name === 'Vehicles' ? 'cars' : 'empty'; this.blip(1500, 0.05, 0.05); this.render(); }
    else if (this.view === 'empty') this.back();
    else if (this.view === 'cars') this.order();
  }
  back() {
    if (this.job) { this.job = null; this.msg = null; this.render(); return; }
    if (this.msg) { this.msg = null; this.render(); return; }
    if (this.view === 'home') this.hide(); else { this.view = 'home'; this.blip(900, 0.05, 0.05); this.render(); }
  }

  // ---------------------------------------------------------------- screens
  render() {
    const A = this.app;
    if (this.view === 'home') {
      this.title.textContent = APPS[this.sel].name;
      A.innerHTML = `<div class="ph-grid">${APPS.map((a, i) => `<div class="ph-ic${i === this.sel ? ' on' : ''}" data-a="icon:${i}" style="--c1:${a.c[0]};--c2:${a.c[1]}">${SVG(a.icon)}${a.icon === 'car' && this.liveCars() ? `<b class="badge">${this.liveCars()}</b>` : ''}</div>`).join('')}</div>
        <div class="ph-hint">MB3 close · arrows or mouse · ENTER open</div>`;
    } else if (this.view === 'empty') {
      const a = APPS[this.sel]; this.title.textContent = a.name;
      A.innerHTML = `<div class="ph-empty"><div class="ph-ic" style="--c1:${a.c[0]};--c2:${a.c[1]}">${SVG(a.icon)}</div>${a.empty}</div>`;
    } else {
      this.title.textContent = 'Vehicles';
      const gi = GARAGE[this.car], s = MODELS[gi.id], cols = s.colors, ci = Math.min(this.col[this.car], cols.length - 1), url = this.pics.get(gi.id, cols[ci]);
      const stats = STAT(s), first = clamp(this.car - 3, 0, GARAGE.length - 4);
      A.innerHTML = `<div class="ph-card"><div class="ph-pic">${url ? `<img src="${url}" alt="">` : SVG('car')}</div>
        <div class="ph-cname"><b>${s.label}</b><small>${Math.round(s.top * 3.6)} KM/H</small></div><div class="ph-note">${gi.note}</div>
        <div class="ph-stats">${Object.entries(stats).map(([k, v]) => `<div><i>${k}</i><u><s style="width:${Math.round(v * 100)}%"></s></u></div>`).join('')}</div>
        <div class="ph-cols">${cols.length > 1 ? `<em data-a="cprev">◄</em>${cols.map((c, i) => `<span class="${i === ci ? 'on' : ''}" data-a="color:${i}" style="--a:${c[0]};--b:${c[1]}"></span>`).join('')}<em data-a="cnext">►</em>` : ''}</div></div>
        <div class="ph-list">${GARAGE.slice(first, first + 4).map((c, j) => `<div class="ph-row${first + j === this.car ? ' on' : ''}" data-a="row:${first + j}">${MODELS[c.id].label}<small>${c.tag}</small></div>`).join('')}</div>`;
    }
    if (this.job) A.insertAdjacentHTML('beforeend', `<div class="ph-msg">Sending your position<div class="ph-dots"><i></i><i></i><i></i></div><small>${MODELS[this.job.model].label} · on its way</small></div>`);
    else if (this.msg) A.insertAdjacentHTML('beforeend', `<div class="ph-msg ${this.msg.err ? 'err' : ''}">${this.msg.ok ? '<div class="ph-ok"><svg viewBox="0 0 24 24"><path d="M5 12.500l5 5L19 7"/></svg></div>' : ''}${this.msg.text}<small>${this.msg.sub || ''}</small></div>`);
    this.hover(this.hot);
  }
  liveCars() { return this.spawned.filter((c) => this.g.cars.includes(c)).length; }
  tickClock() {
    const g = this.g, n = Number(document.getElementById('day')?.textContent) || 1;
    this.day.textContent = ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue'][(n - 1 + 7) % 7];
    this.clock.textContent = g.clock?.text || '09:00';
  }

  // ---------------------------------------------------------------- show / hide
  toggle() { if (this.open) this.hide(); else this.show(); }
  show() {
    const g = this.g;
    if (this.open || g.state !== 'play' || g.combat.wheelOpen || g.combat.health <= 0) return;
    clearTimeout(this.hideTimer);
    this.open = true; this.view = 'home'; this.job = null; this.msg = null; this.hot = null;
    this.el.classList.remove('hidden', 'out'); this.el.classList.add('open'); void this.el.offsetWidth; this.el.classList.add('in');
    this.cur.classList.remove('hidden');
    this.tickClock(); this.render();
    const r = this.el.getBoundingClientRect(); this.cx = r.left + r.width * 0.5; this.cy = r.top + r.height * 0.5; // the cursor starts on the screen
    this.moveCursor();
    this.whoosh(true);
    if (!this.pics.cache.size && !this.pics.dead) setTimeout(() => { for (const c of GARAGE) this.pics.get(c.id, MODELS[c.id].colors[0]); }, 900); // warm the pictures while the phone settles
  }
  /** instant = true when the game is paused or ends: no animation. */
  hide(instant = false) {
    if (!this.open && !this.el.classList.contains('in')) return;
    this.open = false; this.job = null; this.msg = null;
    this.cur.classList.add('hidden'); this.el.classList.remove('open');
    clearTimeout(this.hideTimer);
    if (instant) { this.el.classList.remove('in', 'out'); this.el.classList.add('hidden'); return; }
    this.el.classList.remove('in'); this.el.classList.add('out');
    this.hideTimer = setTimeout(() => { this.el.classList.remove('out'); this.el.classList.add('hidden'); }, 380);
    this.whoosh(false);
  }

  // ---------------------------------------------------------------- sound
  blip(f, len = 0.05, level = 0.05) { const s = this.g.sound; if (s?.ctx) s.tone(s.ctx.currentTime, { type: 'sine', from: f, to: f * 0.97, level, length: len }); }
  whoosh(up) { const s = this.g.sound; if (s?.ctx) { s.burst(s.ctx.currentTime, { type: 'bandpass', freq: up ? 260 : 1700, to: up ? 1700 : 260, level: 0.1, length: 0.32, q: 0.7 }); if (up) this.blip(1760, 0.09, 0.05); } }
  chirp() { const s = this.g.sound; if (s?.ctx) { const t = s.ctx.currentTime; s.tone(t, { type: 'square', from: 1900, to: 1850, level: 0.04, length: 0.09 }); s.tone(t + 0.16, { type: 'square', from: 1900, to: 1850, level: 0.04, length: 0.09 }); } }

  // ---------------------------------------------------------------- delivery
  order() {
    const g = this.g;
    if (g.wanted.level > 0) { this.msg = { err: true, text: 'NO SERVICE', sub: 'The vehicle service will not come while the police are after you.' }; this.blip(300, 0.2, 0.06); return this.render(); }
    this.job = { model: GARAGE[this.car].id, colors: MODELS[GARAGE[this.car].id].colors[Math.min(this.col[this.car], MODELS[GARAGE[this.car].id].colors.length - 1)], t: 0.85 };
    this.blip(1000, 0.08, 0.06); this.render();
  }
  update(dt) {
    this.t += dt;
    if (this.open && (this.clockT -= dt) <= 0) { this.clockT = 1; this.tickClock(); }
    if (this.job && (this.job.t -= dt) <= 0) {
      const job = this.job; this.job = null;
      const ok = this.deliver(job.model, job.colors);
      if (ok) { this.msg = { ok: true, text: 'ON ITS WAY', sub: 'Your car is waiting next to you.' }; this.render(); setTimeout(() => { if (this.open && this.msg?.ok) this.hide(); }, 750); }
      else { this.msg = { err: true, text: 'NO ROOM HERE', sub: 'Move to a more open spot and call again.' }; this.blip(300, 0.2, 0.06); this.render(); }
    }
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]; f.t += dt;
      const k = f.t / 1.3, pop = clamp(f.t / 0.55, 0, 1);
      if (pop < 1 && f.car.group) f.car.group.scale.setScalar(Math.max(0.01, easeOutBack(pop))); else if (f.car.group) f.car.group.scale.setScalar(1);
      f.ring.scale.setScalar(0.5 + k * 2.4 * f.r); f.ring.material.opacity = Math.max(0, 1 - k) ** 1.6 * 0.95;
      f.ring2.scale.setScalar(0.3 + Math.min(1, k * 1.3) * 1.5 * f.r); f.ring2.material.opacity = Math.max(0, 1 - k * 1.2) * 0.7;
      f.beam.scale.set(1 - k * 0.5, 1 + k * 0.6, 1 - k * 0.5); f.beam.material.opacity = Math.max(0, 1 - k * 1.1) ** 2 * 0.3;
      f.ring.position.set(f.car.x, f.y + 0.06, f.car.z); f.ring2.position.copy(f.ring.position); f.beam.position.set(f.car.x, f.y + 1.8, f.car.z);
      if (k >= 1) { this.g.scene.remove(f.ring, f.ring2, f.beam); f.ring.geometry.dispose(); f.ring2.geometry.dispose(); f.beam.geometry.dispose(); f.ring.material.dispose(); f.ring2.material.dispose(); f.beam.material.dispose(); this.fx.splice(i, 1); }
    }
  }

  /** A free patch of ground near the player for a car of this size, as { x, z, h }, or null. */
  findSpot(model) {
    const g = this.g, spec = MODELS[model], inCar = g.player.inCar, P = g.playerPos();
    const base = inCar ? inCar.heading : g.rig.yaw, tmp = [], R = spec.r + 0.3;
    const free = (x, z, h) => {
      const fx = Math.sin(h), fz = Math.cos(h);
      for (const o of spec.offs) {
        const sx = x + fx * o, sz = z + fz * o;
        if (ground.blocked(sx, sz) || circleContacts(g.grid, sx, sz, R, tmp).length) return false;
        if (!inCar && Math.hypot(sx - P.x, sz - P.z) < spec.r + 1.1) return false; // not on top of you
        for (const c of g.cars) {
          if (Math.abs(c.x - sx) > 9 || Math.abs(c.z - sz) > 9) continue;
          const cf = Math.sin(c.heading), cz = Math.cos(c.heading);
          for (const co of c.spec.offs) if (Math.hypot(sx - (c.x + cf * co), sz - (c.z + cz * co)) < R + c.spec.r + 0.2) return false;
        }
      }
      return true;
    };
    // the street nearest to a point, to line the car up with it
    const road = (x, z) => {
      let best = null, bd = Infinity;
      for (const [a, b] of g.graph.edges) {
        const A = g.graph.nodes[a], B = g.graph.nodes[b], ex = B.x - A.x, ez = B.z - A.z, l2 = ex * ex + ez * ez || 1;
        const t = clamp(((x - A.x) * ex + (z - A.z) * ez) / l2, 0, 1), d = Math.hypot(A.x + ex * t - x, A.z + ez * t - z);
        if (d < bd) { bd = d; best = { d, a, b, h: Math.atan2(ex, ez) }; }
      }
      return best && { ...best, w: g.graph.width(best.a, best.b) };
    };
    let pick = null, bestScore = Infinity;
    for (const d of [3.2, 4.4, 5.8, 7.5, 9.5, 12, 16, 22]) {
      for (const da of [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25, Math.PI / 2, -Math.PI / 2, 2, -2, 2.6, -2.6, Math.PI]) {
        const x = P.x + Math.sin(base + da) * d, z = P.z + Math.cos(base + da) * d;
        const rd = road(x, z), onRoad = !!rd && rd.d < rd.w / 2 - 0.5;
        let h = base; if (rd && rd.d < rd.w / 2 + 2.5) { h = rd.h; if (Math.cos(angleWrap(h - base)) < 0) h += Math.PI; }
        const score = d + Math.abs(da) * 1.1 + (onRoad ? 0 : 4);
        if (score < bestScore && free(x, z, h)) { bestScore = score; pick = { x, z, h }; }
      }
      if (pick && bestScore < d) break; // nothing nearer can beat what we have
    }
    return pick;
  }
  deliver(model, colors) {
    const g = this.g, spot = this.findSpot(model); if (!spot) return false;
    // the oldest delivered car makes room for the new one (never the one you sit in)
    this.spawned = this.spawned.filter((c) => g.cars.includes(c));
    while (this.spawned.length >= MAX_DELIVERED) {
      const old = this.spawned.find((c) => c !== g.player.inCar && !c.driver); if (!old) break;
      old.remove(g.scene); g.cars = g.cars.filter((c) => c !== old); this.spawned = this.spawned.filter((c) => c !== old);
    }
    const car = new Car(g.scene, { x: spot.x, z: spot.z, heading: spot.h, model, colors });
    car.owned = true; car.delivered = true; car.syncMesh(0);
    g.cars.push(car); this.spawned.push(car);
    car.group.scale.setScalar(0.01);
    this.effect(car); this.chirp(); g.sound.ding?.();
    g.hud.toast(car.spec.label, 'Delivered · F to get in');
    return true;
  }
  /** The glow that marks the arrival: two rings on the road and a beam of light. */
  effect(car) {
    const r = car.spec.len * 0.42, y = ground.y(car.x, car.z);
    const mat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 56).rotateX(-Math.PI / 2), mat('#7fc8ff')); // cool blue-white, so it is never mistaken for the gold mission markers
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 56).rotateX(-Math.PI / 2), mat('#e4f4ff'));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 3.6, 28, 1, true), mat('#9fd6ff'));
    beam.renderOrder = 3; ring.renderOrder = ring2.renderOrder = 3;
    this.g.scene.add(ring, ring2, beam);
    this.fx.push({ ring, ring2, beam, car, r, y, t: 0 });
  }
}
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; };
