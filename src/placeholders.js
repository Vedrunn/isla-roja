// Placeholder buildings: the building types the city's modelled buildings (herobuildings.js) do not include, drawn with basic 3D shapes at
// the size of the buildings already in the game (the rows are 12-16 m deep and 17-32 m wide, 11-26 m high; the Villa del Vedado's lot is
// 16 x 21 m). Each is one function below, easy to find and replace with a finished model: KINDS[kind] returns its parts in the building's
// own frame (x along the street, z towards the street, y up from its floor).
//
// Every placeholder is also listed with a label and a small marker (MARKERS). They are development aids, never part of the normal view:
// press F8 (or open the game with ?labels=1) to show a post and a text label over each placeholder and each commercial building, F8 again
// to hide them. They are only built the first time they are asked for.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = (hex) => new THREE.Color(hex);
const COL = {
  white: '#f3f0e8', ivory: '#ece4cf', cream: '#e6dcc0', beige: '#d6c7a4', sand: '#d8c9a0', grey: '#c9c7c0', paleblue: '#bcd3dc', glass: '#3c5a66', dark: '#3a3834',
  roof: '#d9d4c6', olive: '#5f6a3c', military: '#4c5a34', darkgreen: '#38482c', milgrey: '#7b7f79', concrete: '#a9a69c', mbeige: '#a99f7c', asphalt: '#3c3c39',
  yellow: '#e6c24a', red: '#b8332a', blue: '#2f78a8', water: '#4aa6c4', green: '#4f7a3a', hedge: '#3d6a32', wood: '#7a5a38', canvas: '#c9b98f', rust: '#8a4a32', black: '#1e1e1e',
};
const col = (c) => C(COL[c] || c);

/** A parts builder: boxes and cylinders in the building's frame, each with a colour (merged by `merge`). */
class Kit {
  constructor() { this.parts = []; }
  add(g, c, nonIndexed = true) {
    const n = g.attributes.position.count, k = col(c), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    for (const nm of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(nm)) g.deleteAttribute(nm);
    this.parts.push(nonIndexed && g.index ? g.toNonIndexed() : g);
    return this;
  }
  /** A box w x h x d whose floor-centre is at (x, y, z). */
  box(w, h, d, x, y, z, c, ry = 0) { return this.add(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y + h / 2, z), c); }
  cyl(r0, r1, h, x, y, z, c, seg = 12) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y + h / 2, z), c); }
  /** A gable roof (prism) over a w x d plan, eave at y, ridge along x. */
  gable(w, d, h, x, y, z, c) {
    const s = new THREE.Shape(); s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, h); s.closePath();
    return this.add(new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x - w / 2 + 0, y, z).translate(0, 0, 0), c);
  }
  /** A row of windows (dark glass boxes) on the front (+z) and back faces. */
  band(w, d, y, h, z0, c = 'glass', n = 0) {
    for (const s of [1, -1]) this.box(w - 1.2, h, 0.12, 0, y, s * (d / 2 + 0.02) + z0, c);
    return this;
  }
}
const merge = (kit) => mergeGeometries(kit.parts, false);

// ---------------------------------------------------------------- the kinds
/** o: { w, d, h: the body's size, zc: its centre's z, pal: the quarter's wall colour, seed }. Returns the Kit. */
export const KINDS = {
  // a detached modernist villa: a white ground floor and a cantilevered upper floor with a ribbon of glass, flat roof slab, carport, garden wall
  villa(o) {
    const k = new Kit(), { w, d, zc, pal } = o;
    k.box(w, 3.4, d, 0, 0, zc, pal);                                           // ground floor
    k.box(w * 0.78, 3.0, d * 0.86, w * 0.12, 3.4, zc - d * 0.04, o.trim || 'white');   // the upper floor, pushed to one side
    k.box(w * 0.78 + 1.2, 0.35, d * 0.86 + 1.2, w * 0.12, 6.4, zc - d * 0.04, 'roof');   // the roof slab's overhang
    k.box(w - 1.0, 1.7, 0.14, 0, 0.9, zc + d / 2 + 0.03, 'glass');             // the ground floor's glass
    k.box(w * 0.7, 1.3, 0.14, w * 0.12, 4.3, zc - d * 0.04 + d * 0.43 + 0.03, 'glass');   // the upper ribbon
    k.box(5, 0.3, 4.5, -w / 2 + 2.5, 3.2, zc + d / 2 + 2.2, 'roof');          // the carport's roof
    k.box(0.35, 3.2, 0.35, -w / 2 + 0.4, 0, zc + d / 2 + 4.2, 'white'); k.box(0.35, 3.2, 0.35, -w / 2 + 4.6, 0, zc + d / 2 + 4.2, 'white');
    k.box(w * 0.5, 0.9, 0.3, w * 0.2, 0, zc + d / 2 + 6.3, 'beige');            // the garden wall by the gate
    k.box(o.pw ? o.pw - 2 : w + 8, 0.6, 0.4, 0, 0, o.fz ?? zc + d / 2 + 7.2, 'hedge'); // the hedge along the front
    return k;
  },
  // a large detached mansion: a main block with a columned portico, a wing, a pool at the back
  mansion(o) {
    const k = new Kit(), { w, d, zc, pal } = o;
    k.box(w * 0.62, 6.2, d, -w * 0.19, 0, zc, pal);                              // the main block
    k.box(w * 0.4, 4.6, d * 0.72, w * 0.3, 0, zc - d * 0.1, o.trim || 'ivory');  // the wing
    k.box(w * 0.62 + 1, 0.4, d + 1, -w * 0.19, 6.2, zc, 'roof'); k.box(w * 0.4 + 1, 0.4, d * 0.72 + 1, w * 0.3, 4.6, zc - d * 0.1, 'roof');
    for (let i = 0; i < 6; i++) k.box(0.5, 5.2, 0.5, -w * 0.45 + i * (w * 0.52 / 5), 0, zc + d / 2 + 2.4, 'white');   // the portico's columns
    k.box(w * 0.52 + 1, 0.5, 5, -w * 0.19, 5.2, zc + d / 2 + 2.2, 'roof');
    k.box(w * 0.5, 1.6, 0.14, -w * 0.19, 1.2, zc + d / 2 + 0.05, 'glass'); k.box(w * 0.5, 1.4, 0.14, -w * 0.19, 3.6, zc + d / 2 + 0.05, 'glass');
    k.box(10, 0.08, 5, w * 0.3, 0, zc - d / 2 - 5.5, 'water');                   // the pool
    k.box(o.pw ? o.pw - 2 : w + 10, 0.7, 0.4, 0, 0, o.fz ?? zc + d / 2 + 9, 'hedge');
    return k;
  },
  // a beach hotel: a glass podium (lobby) and a slab of rooms with balconies, a canopy at the entrance, a pool deck behind
  hotel(o) {
    const k = new Kit(), { w, d, h, zc, pal } = o;
    k.box(w * 0.82, 4.6, d * 1.15, 0, 0, zc + d * 0.1, 'glass'); k.box(w * 0.82 + 1, 0.5, d * 1.15 + 1, 0, 4.6, zc + d * 0.1, 'roof');   // the lobby podium
    k.box(w, h - 5.1, d * 0.78, 0, 5.1, zc - d * 0.1, pal);                      // the room slab
    for (let f = 0; f < Math.floor((h - 5.1) / 3.2); f++) {                       // a balcony and a glazed band on every floor
      k.box(w - 1.2, 1.3, 0.12, 0, 6.4 + f * 3.2, zc - d * 0.1 + d * 0.39 + 0.03, 'glass');
      k.box(w - 0.8, 0.2, 1.6, 0, 5.9 + f * 3.2, zc - d * 0.1 + d * 0.39 + 0.7, 'white');
    }
    k.box(w + 0.6, 0.5, d * 0.78 + 0.6, 0, h, zc - d * 0.1, 'roof'); k.box(w * 0.3, 2.6, d * 0.4, w * 0.2, h + 0.5, zc - d * 0.1, pal);   // the roof and its lift hut
    k.box(9, 0.4, 6, 0, 3.4, zc + d * 0.67 + 3, 'blue');                          // the entrance canopy
    k.box(14, 0.08, 7, w * 0.25, 0, zc - d * 0.5 - 6, 'water');                   // the pool
    k.box(o.pw ? o.pw - 2 : w, 0.6, 0.4, 0, 0, o.fz ?? zc + d * 0.7 + 9, 'hedge');
    return k;
  },
  // holiday apartments: four storeys stepped back, a ribbon of balconies
  resort(o) {
    const k = new Kit(), { w, d, h, zc, pal } = o;
    for (let f = 0; f < 4; f++) {
      const dd = d - f * 1.6, ww = w - f * 1.4;
      k.box(ww, 3.2, dd, 0, f * 3.4, zc - f * 0.8, f % 2 ? o.trim || 'white' : pal);
      k.box(ww - 1.2, 1.3, 0.12, 0, f * 3.4 + 1, zc - f * 0.8 + dd / 2 + 0.03, 'glass');
      k.box(ww + 0.4, 0.22, 1.3, 0, f * 3.4 + 0.1, zc - f * 0.8 + dd / 2 + 0.6, 'white');
    }
    k.box(w - 4, 0.4, d - 6, 0, 13.6, zc - 3, 'roof');
    k.box(o.pw ? o.pw - 2 : w, 0.6, 0.4, 0, 0, o.fz ?? zc + d / 2 + 7, 'hedge');
    return k;
  },
  // a beachfront villa / holiday bungalow: a low white box under a wide flat roof, a terrace
  bungalow(o) {
    const k = new Kit(), { w, d, zc, pal } = o;
    k.box(w, 3.2, d, 0, 0, zc, pal); k.box(w + 2.4, 0.3, d + 3, 0, 3.2, zc + 0.5, 'roof');
    k.box(w - 1.2, 1.9, 0.12, 0, 0.7, zc + d / 2 + 0.03, 'glass');
    k.box(w, 0.25, 4, 0, 0, zc + d / 2 + 2.2, 'sand');                          // the terrace
    k.box(2, 2.4, 0.15, w / 3, 0.3, zc + d / 2 + 4.6, 'canvas');                // a beach awning
    return k;
  },
  // a coastal restaurant: a pavilion under a pergola, a terrace with tables, a sign board
  restaurant(o) {
    const k = new Kit(), { w, d, zc, pal } = o;
    k.box(w * 0.6, 4.4, d, -w * 0.2, 0, zc - 0.5, pal); k.box(w * 0.6 + 0.8, 0.3, d + 0.8, -w * 0.2, 4.4, zc - 0.5, 'roof');
    k.box(w * 0.55, 2.6, 0.12, -w * 0.2, 0.8, zc + d / 2 - 0.4, 'glass');
    k.box(w, 0.25, 8, 0, 0, zc + d / 2 + 3, 'sand');                              // the terrace
    for (const x of [-w / 2 + 1, 0, w / 2 - 1]) for (const z of [zc + d / 2 + 0.6, zc + d / 2 + 6.4]) k.box(0.25, 3, 0.25, x, 0, z, 'wood');
    k.box(w, 0.22, 7, 0, 3, zc + d / 2 + 3.5, 'canvas');                          // the pergola
    for (let i = 0; i < 4; i++) k.cyl(0.8, 0.8, 0.8, -w / 2 + 3 + i * 4.5, 0.25, zc + d / 2 + 4, 'white', 8);
    return k;
  },
  // ---- the military installation of El Morro (milbase.js)
  barracks(o) {
    const k = new Kit(), { w, d, zc } = o, H = o.h || 4.6, floors = H > 6.5 ? 2 : 1;
    k.box(w, H, d, 0, 0, zc, 'mbeige'); k.box(w + 0.8, 0.35, d + 0.8, 0, H, zc, 'milgrey');
    for (let f = 0; f < floors; f++) for (const sd of [1, -1]) k.box(w * 0.93, 1.3, 0.12, 0, 1.5 + f * 3.3, zc + sd * (d / 2 + 0.03), 'dark');
    k.box(w * 0.5, 0.12, d + 1.2, 0, H + 0.35, zc, 'olive');                      // a roof stripe
    k.box(3.2, 3.2, 0.15, -w / 2 + 6, 0, zc + d / 2 + 0.05, 'darkgreen');       // the door
    k.box(w, 0.2, 3, 0, 0, zc + d / 2 + 1.6, 'concrete');                         // the path along the front
    return k;
  },
  admin(o) {
    const k = new Kit(), { w, d, zc } = o;
    k.box(w, 7.4, d, 0, 0, zc, 'mbeige'); k.box(w + 0.8, 0.5, d + 0.8, 0, 7.4, zc, 'concrete');
    for (const f of [0, 1]) k.box(w * 0.88, 1.4, 0.12, 0, 1.6 + f * 3.2, zc + d / 2 + 0.03, 'glass');
    k.box(4, 0.35, 3, 0, 3, zc + d / 2 + 1.5, 'concrete'); k.box(0.4, 3, 0.4, -1.8, 0, zc + d / 2 + 2.8, 'concrete'); k.box(0.4, 3, 0.4, 1.8, 0, zc + d / 2 + 2.8, 'concrete');
    k.cyl(0.08, 0.08, 9, w / 2 - 2, 7.9, zc, 'white', 5); k.box(1.6, 1.0, 0.05, w / 2 - 1.2, 15.6, zc, 'red');   // the flagpole
    return k;
  },
  garage(o) {
    const k = new Kit(), { w, d, zc } = o, n = Math.max(3, Math.round(w / 6.8));
    k.box(w, 5.4, d, 0, 0, zc, 'milgrey'); k.box(w + 0.8, 0.4, d + 0.8, 0, 5.4, zc, 'concrete');
    for (let i = 0; i < n; i++) k.box(w / n - 1.2, 4.2, 0.16, -w / 2 + (i + 0.5) * (w / n), 0, zc + d / 2 + 0.05, 'darkgreen');
    k.box(w, 0.3, 6, 0, 0, zc + d / 2 + 3, 'concrete');
    return k;
  },
  warehouse(o) {
    const k = new Kit(), { w, d, zc } = o;
    const H = o.h || 6;
    k.box(w, H, d, 0, 0, zc, 'olive'); k.gable(w + 0.6, d + 0.6, 2.4, 0, H, zc, 'milgrey');
    k.box(5, Math.min(H - 1.6, 5.2), 0.16, -w / 4, 0, zc + d / 2 + 0.05, 'darkgreen'); k.box(5, Math.min(H - 1.6, 5.2), 0.16, w / 4, 0, zc + d / 2 + 0.05, 'darkgreen');
    k.box(w, 0.3, 5, 0, 0, zc + d / 2 + 2.5, 'concrete');
    return k;
  },
  guard(o) {
    const k = new Kit();
    k.box(3.2, 2.8, 3.2, 0, 0, 0, 'olive'); k.box(4, 0.3, 4, 0, 2.8, 0, 'darkgreen'); k.box(2.0, 1.1, 0.1, 0, 1.2, 1.62, 'glass'); k.box(1.4, 1.1, 0.1, 1.2, 0, 1.62, 'dark');
    return k;
  },
  checkpoint(o) {
    const k = new Kit(), { w } = o;
    k.box(3.4, 2.8, 2.8, -w / 2 - 2.2, 0, 0, 'olive'); k.box(4.2, 0.3, 3.6, -w / 2 - 2.2, 2.8, 0, 'darkgreen'); k.box(2.2, 1.1, 0.1, -w / 2 - 2.2, 1.2, 1.42, 'glass');
    for (let i = 0; i < Math.round(w / 1.0); i++) k.box(1.0, 0.18, 0.18, -w / 2 + 0.5 + i, 1.05, 0, i % 2 ? 'white' : 'red');   // the barrier arm, red and white
    k.box(0.3, 1.2, 0.3, -w / 2, 0, 0, 'concrete');
    for (const z of [-2.4, 2.4]) for (const x of [-w / 2 + 1, w / 2 - 1]) k.box(1.8, 0.9, 0.8, x, 0, z, 'canvas');   // sandbags
    return k;
  },
  tankpark(o) {
    const k = new Kit(), { w, d } = o;
    k.box(w, 0.25, d, 0, 0, 0, 'concrete');
    for (let i = 0; i < 4; i++) k.box(0.2, 0.05, d - 4, -w / 2 + 6 + i * ((w - 12) / 3), 0.25, 0, 'yellow');   // the parking lines
    k.box(w, 1.0, 0.5, 0, 0, -d / 2 - 0.3, 'canvas'); k.box(0.5, 1.0, d, w / 2 + 0.3, 0, 0, 'canvas');   // a sandbag wall on two sides
    return k;
  },
  helipad(o) {
    const k = new Kit(), r = o.r || 15;
    k.cyl(r, r, 0.3, 0, 0, 0, 'concrete', 32);
    k.cyl(r * 0.8, r * 0.8, 0.05, 0, 0.3, 0, 'milgrey', 32);
    k.box(1.4, 0.06, r * 0.9, -r * 0.2, 0.3, 0, 'yellow'); k.box(1.4, 0.06, r * 0.9, r * 0.2, 0.3, 0, 'yellow'); k.box(r * 0.4, 0.06, 1.4, 0, 0.3, 0, 'yellow');
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.box(0.5, 0.4, 0.5, Math.cos(a) * (r + 0.4), 0, Math.sin(a) * (r + 0.4), i % 2 ? 'red' : 'white'); }
    return k;
  },
  training(o) {
    const k = new Kit(), { w, d } = o;
    k.box(w, 0.06, d, 0, 0, 0, '#8a7d5c');                                         // the trodden ground
    for (let i = 0; i < 6; i++) k.box(5, 2.0, 0.5, -w / 2 + 8 + i * ((w - 16) / 5), 0, i % 2 ? 6 : -2, 'concrete');     // the wall obstacles
    k.box(w * 0.5, 0.5, 0.5, 0, 0, d / 2 - 6, 'wood'); k.box(0.5, 3, w * 0.0 + 0.5, -w / 4, 0, d / 2 - 6, 'wood'); // a rail and a post
    for (let i = 0; i < 5; i++) k.cyl(0.55, 0.55, 0.4, -w / 2 + 6 + i * 2.2, 0, -d / 2 + 6, 'black', 10);              // a line of tyres
    for (let i = 0; i < 4; i++) { k.box(0.1, 1.9, 0.1, -w / 2 + 8 + i * 8, 0, d / 2 - 3, 'wood'); k.box(0.9, 1.6, 0.06, -w / 2 + 8 + i * 8, 0.3, d / 2 - 3.06, 'canvas'); }   // targets
    return k;
  },
  flagpole(o) { const k = new Kit(); k.cyl(0.1, 0.12, 14, 0, 0, 0, 'white', 6); k.box(2.4, 1.5, 0.05, 1.3, 12, 0, 'red'); k.box(0.9, 1.5, 0.06, 0.45, 12, 0, 'blue'); return k; },
  // the mess hall: a long low hall with a chimney and a covered porch
  mess(o) {
    const k = new Kit(), { w, d, zc } = o;
    k.box(w, 4.4, d, 0, 0, zc, 'cream'); k.box(w + 0.8, 0.35, d + 0.8, 0, 4.4, zc, 'milgrey');
    k.box(w * 0.9, 1.4, 0.12, 0, 1.4, zc + d / 2 + 0.03, 'glass'); k.box(w * 0.9, 1.4, 0.12, 0, 1.4, zc - d / 2 - 0.03, 'glass');
    k.cyl(0.55, 0.55, 3.2, w / 2 - 4, 4.7, zc - d / 4, 'concrete', 8);
    k.box(7, 0.25, 4, 0, 3.4, zc + d / 2 + 2, 'darkgreen'); for (const x of [-3.2, 3.2]) k.box(0.3, 3.4, 0.3, x, 0, zc + d / 2 + 3.6, 'concrete');
    return k;
  },
  // the field hospital / medical post: white, with a red cross
  medical(o) {
    const k = new Kit(), { w, d, zc } = o;
    k.box(w, 5, d, 0, 0, zc, 'white'); k.box(w + 0.8, 0.35, d + 0.8, 0, 5, zc, 'concrete');
    k.box(w * 0.85, 1.3, 0.12, 0, 1.6, zc + d / 2 + 0.03, 'glass'); k.box(w * 0.85, 1.3, 0.12, 0, 1.6, zc - d / 2 - 0.03, 'glass');
    k.box(4.2, 1.1, 0.14, 0, 3.2, zc + d / 2 + 0.06, 'red'); k.box(1.1, 4.2, 0.14, 0, 1.7, zc + d / 2 + 0.07, 'red');
    k.box(5, 0.25, 4, w / 2 - 4, 3.3, zc + d / 2 + 2, 'concrete');
    return k;
  },
  // an earth-covered ammunition store: a concrete door in a grassed mound, with a blast wall
  bunker(o) {
    const k = new Kit(), { w, d, zc } = o;
    k.box(w + 3, 2.4, d + 3, 0, 0, zc, 'green'); k.box(w, 1.4, d, 0, 2.4, zc, 'green'); k.box(w - 4, 0.8, d - 4, 0, 3.8, zc, 'hedge');
    k.box(4, 2.8, 0.6, 0, 0, zc + d / 2 + 1.6, 'concrete'); k.box(2.6, 2.2, 0.2, 0, 0, zc + d / 2 + 1.95, 'darkgreen');
    k.box(7, 1.8, 0.5, 0, 0, zc + d / 2 + 4.4, 'concrete');                       // the blast wall in front of the door
    return k;
  },
  // a vehicle park: a paved square with painted bays (n of them, bw metres wide) and a sign; milbase.js stands the trucks in the bays
  vehiclepark(o) {
    const k = new Kit(), { w, d, n = 6, bw = 4.8 } = o;
    k.box(w, 0.18, d, 0, 0, 0, 'concrete');
    for (let i = 0; i <= n; i++) k.box(0.14, 0.03, d - 1.4, -w / 2 + 1 + i * bw, 0.18, 0, 'white');
    k.box(w, 0.9, 0.4, 0, 0, -d / 2 - 0.3, 'canvas');
    k.box(0.15, 2.6, 0.15, -w / 2 - 0.8, 0, d / 2, 'dark'); k.box(1.5, 0.9, 0.08, -w / 2 - 0.8, 2.0, d / 2, 'yellow');
    return k;
  },
  // the fuel depot: four storage tanks in a low bund, with a pump house
  fuel(o) {
    const k = new Kit(), { w, d, zc } = o;
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { k.cyl(4.4, 4.4, 6.5, x * (w / 4), 0, zc + z * (d / 4), 'milgrey', 16); k.cyl(4.5, 4.5, 0.35, x * (w / 4), 6.5, zc + z * (d / 4), 'concrete', 16); }
    for (const sd of [1, -1]) { k.box(w, 0.8, 0.4, 0, 0, zc + sd * d / 2, 'concrete'); k.box(0.4, 0.8, d, sd * w / 2, 0, zc, 'concrete'); }
    k.box(5, 3, 4, 0, 0, zc, 'olive'); k.box(5.6, 0.3, 4.6, 0, 3, zc, 'darkgreen');
    for (const x of [-2.6, 0, 2.6]) k.cyl(0.3, 0.3, 1.2, x, 0, zc + d / 2 + 2.2, 'rust', 6);
    return k;
  },
  // the radio and radar station: a mast, a dish and an equipment hut
  radar(o) {
    const k = new Kit(), { zc = 0 } = o;
    k.box(9, 3.6, 6, 0, 0, zc, 'milgrey'); k.box(9.8, 0.3, 6.8, 0, 3.6, zc, 'concrete');
    k.cyl(0.35, 0.5, 30, 6, 0, zc - 2, 'concrete', 8); for (let i = 0; i < 3; i++) k.box(3.4 - i * 0.7, 0.12, 0.12, 6, 12 + i * 6, zc - 2, 'red');
    k.cyl(0.4, 0.55, 5, -5, 3.9, zc, 'white', 8); k.cyl(3.2, 0.4, 1.4, -5, 8.9, zc, 'white', 20);   // the dish
    k.box(3, 2.2, 0.14, 0, 0, zc + 3.05, 'darkgreen');
    return k;
  },
  // a watch tower on legs, with a cab and a searchlight
  tower(o) {
    const k = new Kit();
    for (const [x, z] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) k.box(0.35, 7, 0.35, x, 0, z, 'concrete');
    k.box(3.4, 0.3, 3.4, 0, 3.5, 0, 'dark'); k.box(3.8, 0.3, 3.8, 0, 7, 0, 'darkgreen');
    k.box(3.6, 2.2, 3.6, 0, 7.3, 0, 'olive'); k.box(4.4, 0.3, 4.4, 0, 9.5, 0, 'darkgreen'); k.box(3.0, 1.0, 0.1, 0, 7.9, 1.85, 'glass');
    k.cyl(0.35, 0.35, 0.8, 1.2, 9.8, 1.2, 'dark', 8);
    return k;
  },
  // the parade ground: a big paved square with a saluting base and flagpoles at one end
  parade(o) {
    const k = new Kit(), { w, d } = o;
    k.box(w, 0.2, d, 0, 0, 0, 'concrete'); k.box(w - 4, 0.04, 0.3, 0, 0.2, 0, 'white'); k.box(0.3, 0.04, d - 4, 0, 0.2, 0, 'white');
    k.box(14, 1.1, 3.2, 0, 0, -d / 2 - 2.6, 'concrete'); k.box(14.6, 0.3, 3.8, 0, 3.2, -d / 2 - 2.6, 'darkgreen');
    for (const x of [-6.6, 6.6]) k.box(0.3, 2.2, 0.3, x, 1.1, -d / 2 - 2.6, 'concrete');
    for (const x of [-12, 12]) { k.cyl(0.09, 0.11, 11, x, 0, -d / 2 - 1.2, 'white', 6); k.box(1.9, 1.2, 0.05, x + 1.1, 9.4, -d / 2 - 1.2, x < 0 ? 'red' : 'blue'); }
    return k;
  },
  // a rifle range: a firing line under a roof, a long lane and a stop butt with targets
  range(o) {
    const k = new Kit(), { w, d } = o;
    k.box(w, 0.08, d, 0, 0, 0, '#8a7d5c'); k.box(w, 0.1, 1.2, 0, 0, d / 2 - 2, 'concrete');
    k.box(w - 4, 0.25, 4.5, 0, 2.7, d / 2 - 2.4, 'darkgreen'); for (const x of [-w / 2 + 3, w / 2 - 3]) k.box(0.3, 2.8, 0.3, x, 0, d / 2 - 4, 'concrete');
    k.box(w, 3.6, 2.6, 0, 0, -d / 2 + 1.5, 'green'); k.box(w - 3, 1.4, 2.0, 0, 3.6, -d / 2 + 1.5, 'hedge');
    for (let i = 0; i < 6; i++) { const x = -w / 2 + 6 + i * ((w - 12) / 5); k.box(0.1, 1.9, 0.1, x, 0, -d / 2 + 4, 'wood'); k.box(0.9, 1.6, 0.06, x, 0.3, -d / 2 + 3.95, 'canvas'); }
    return k;
  },
};

/** Where a wall goes: a solid concrete wall with pilasters and two strands of barbed wire on top, along a polyline (world metres, y from ground(x, z)),
 *  with gaps [from, to] (arc metres) left open. It stands 1.2 m into the ground, so a slope never leaves a gap under it. */
export function fenceGeometry(poly, ground, gaps = [], { h = 3.0, step = 4, skip = null } = {}) {
  const k = new Kit(); let s = 0;
  const open = (a) => gaps.some(([g0, g1]) => a >= g0 && a <= g1);
  for (let i = 1; i < poly.length; i++) {
    const [ax, az] = poly[i - 1], [bx, bz] = poly[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step)), ry = Math.atan2(-(bz - az), bx - ax);
    for (let j = 0; j < n; j++) {
      const t0 = j / n, t1 = (j + 1) / n, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1, a = s + L * t0;
      if (open(a) || open(a + L / n)) continue;
      if (skip && (skip(x0, z0) || skip(x1, z1))) continue;
      const ya = ground(x0, z0), yb = ground(x1, z1), lo = Math.min(ya, yb), hi = Math.max(ya, yb), len = L / n;
      if (!(ya > -0.8 && yb > -0.8)) continue;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      k.add(new THREE.BoxGeometry(len + 0.1, hi - lo + 1.2 + h, 0.4).rotateY(ry).translate(mx, lo - 1.2 + (hi - lo + 1.2 + h) / 2, mz), 'concrete');                 // the wall
      k.add(new THREE.BoxGeometry(len + 0.1, 0.18, 0.62).rotateY(ry).translate(mx, hi + h + 0.09, mz), 'milgrey');                                                    // its coping
      k.box(0.7, hi - lo + 1.2 + h + 0.25, 0.7, x0, lo - 1.2, z0, 'milgrey');                                                                                           // the pilaster
      for (const dy of [0.45, 0.9]) k.add(new THREE.BoxGeometry(len, 0.04, 0.04).rotateY(ry).translate(mx, hi + h + 0.18 + dy, mz), 'dark');                          // the wire
      k.box(0.08, 1.0, 0.08, x0, hi + h + 0.18, z0, 'dark');
    }
    s += L;
  }
  return k;
}

// ---------------------------------------------------------------- building them
const MAT = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
/** Where the markers are asked for: { x, y, z, text, kind } (kind: 'placeholder', 'shop', 'landmark', 'military') */
export const MARKERS = [];
const TILE = 250;

/**
 * Builds the placeholders. items: { kind, x, z, a (turn: local +z faces (sin a, cos a)), y (the floor), foot (the lowest ground under it), o (the kind's options),
 * box: [hx, hz, cx, cz in the local frame, height] for the collision }. Merged into one mesh per 250 m square (so the view culls them).
 */
export function buildPlaceholders(scene, grid, items, name = 'placeholders') {
  const tiles = new Map(), M = new THREE.Matrix4(), R = new THREE.Matrix4(), T = new THREE.Matrix4();
  let tris = 0;
  for (const it of items) {
    const build = KINDS[it.kind]; if (!build) continue;
    const kit = build(it.o || {});
    // a foundation under it where the ground falls away
    if (it.foot !== undefined && it.y - it.foot > 0.15 && it.plinth) { const [pw, pd, px, pz] = it.plinth; kit.box(pw, it.y - it.foot + 0.1, pd, px, -(it.y - it.foot), pz, 'concrete'); }
    M.multiplyMatrices(T.makeTranslation(it.x, it.y, it.z), R.makeRotationY(it.a));
    const key = `${Math.floor(it.x / TILE)},${Math.floor(it.z / TILE)}`;
    let list = tiles.get(key); if (!list) tiles.set(key, (list = []));
    for (const g of kit.parts) { const c = g.clone(); c.applyMatrix4(M); list.push(c); }
    if (it.collide) for (const [hx, hz, cx, cz, h] of it.collide) {
      const c = Math.cos(it.a), s = Math.sin(it.a), wx = it.x + cx * c + cz * s, wz = it.z - cx * s + cz * c;
      grid.add({ cx: wx, cz: wz, hx, hz, a: it.a, h: it.y + h });
    }
    if (it.label) MARKERS.push({ x: it.x, y: it.y + (it.top ?? 8), z: it.z, text: it.label, kind: it.mk || 'placeholder' });
  }
  const group = new THREE.Group(); group.name = name; scene.add(group);
  const mat = MAT();
  for (const list of tiles.values()) {
    const g = mergeGeometries(list, false); if (!g) continue;
    g.computeBoundingSphere(); tris += g.attributes.position.count / 3;
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.name = name; group.add(m);
  }
  return { group, triangles: tris };
}

/** Builds a free-standing merged mesh (a fence, a pad...) from a Kit's parts, already in world coordinates. */
export function addKit(scene, kit, name) {
  if (!kit.parts.length) return null;
  const g = mergeGeometries(kit.parts, false); if (!g) return null;
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, MAT()); m.castShadow = m.receiveShadow = true; m.name = name; scene.add(m); return m;
}
export { Kit };

// ---------------------------------------------------------------- the development markers (F8 / ?labels=1)
const MK_COL = { placeholder: '#ff9f1c', shop: '#2ec4b6', landmark: '#e71d36', military: '#9bc53d' };
let overlay = null, shown = false;
function labelTexture(text, color) {
  const c = document.createElement('canvas'), x = c.getContext('2d'); x.font = 'bold 40px sans-serif';
  const w = Math.ceil(x.measureText(text).width) + 36; c.width = w; c.height = 64;
  x.font = 'bold 40px sans-serif'; x.fillStyle = 'rgba(20,20,20,0.82)'; x.fillRect(0, 0, w, 64); x.strokeStyle = color; x.lineWidth = 5; x.strokeRect(2.5, 2.5, w - 5, 59);
  x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(text, 18, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return [t, w / 64];
}
/** Shows or hides the development markers (a post and a label over each placeholder and commercial building). Built on first use. */
export function showMarkers(scene, on = !shown) {
  shown = on;
  if (on && !overlay) {
    overlay = new THREE.Group(); overlay.name = 'dev markers';
    const post = new THREE.CylinderGeometry(0.18, 0.18, 1, 5), pm = {};
    for (const mk of MARKERS) {
      const color = MK_COL[mk.kind] || '#fff', y0 = mk.y - (mk.base ?? 0);
      const [tex, ar] = labelTexture(mk.text, color), sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false }));
      sp.scale.set(3.4 * ar, 3.4, 1); sp.position.set(mk.x, mk.y + 5, mk.z); sp.renderOrder = 20;
      const p = new THREE.Mesh(post, pm[color] || (pm[color] = new THREE.MeshBasicMaterial({ color, fog: false })));
      p.scale.set(1, 5, 1); p.position.set(mk.x, mk.y + 2.5, mk.z);
      overlay.add(sp, p);
    }
    scene.add(overlay);
  }
  if (overlay) overlay.visible = on;
  return on;
}
/** Wires F8 (and ?labels=1). */
export function installMarkerKey(scene) {
  if (new URLSearchParams(location.search).has('labels')) showMarkers(scene, true);
  addEventListener('keydown', (e) => { if (e.code === 'F8') { e.preventDefault(); showMarkers(scene); } });
}
