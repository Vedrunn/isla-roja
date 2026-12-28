// Characters modelled in Blender (see blender/ in the project notes): a .pbin file per look holding every level of detail.
// Format: "PEOP" | u32 version | u32 jsonLength | json | binary blob. Per vertex: position f32x3, normal i8x4, colour u8x4 (sRGB),
// material u8, skin bones u8x4, skin weights u8x4. The material table gives the shader's surf / pat / colour2 for each material id.
// This turns a file into the same vertex arrays person.js builds, so the people material and the 21-bone skeleton work unchanged.
// Version 2 files ("hero": true in the json) are on a skeleton of their own (herorig.js): their fingers have bones, so they are left as modelled.

import { gripHands } from './handgrip.js';

const SRGB = (() => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; t[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); } return t; })();

const files = new Map();

/** Fetch and parse a .pbin once. Resolves { json, lods: [arrays per level] }. Supports raw, gzipped (.pbin / .pbin.gz), and legacy .b64. */
export function loadAsset(url) {
  if (files.has(url)) return files.get(url);
  const p = fetch(url).then(async (r) => {
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    if (url.split('?')[0].endsWith('.b64')) return unpack(r);
    const buf = await r.arrayBuffer(), b = new Uint8Array(buf, 0, 2);
    if (b[0] === 0x1f && b[1] === 0x8b) return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return buf;
  }).then(parse);
  files.set(url, p);
  return p;
}

async function unpack(r) {
  const bin = atob(await r.text());                          // (atob skips the line breaks)
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const WATCH_BONE = 34;   // lowerarm02.L (herobones.js)
/** The case was modelled standing off the strap at its elbow end (8 mm of air, plain to see in first person): lay it along the wrist and bed it into the strap. */
function seat({ position: p, normal: n }, i, [cx, cy]) {
  const a = i * 3, b = a + 1, co = Math.cos(0.095), si = Math.sin(0.095), x = p[a] - cx, y = p[b] - cy, u = n[a], v = n[b];
  p[a] = cx - 0.004 + x * co - y * si; p[b] = cy - 0.0025 + x * si + y * co; n[a] = u * co - v * si; n[b] = u * si + v * co;
}

/**
 * A hero's watch is tied to one bone of the forearm, so a bent wrist came through its strap: every point of the strap moves as the skin under it does
 * instead, and the case, which is stiff, as the skin under its middle. (The belt and its buckle are of the same materials: the watch is what hangs on that bone.)
 */
function wearWatch(o, mat, mats) {
  const id = (name) => mats.findIndex((m) => m.name === name), skin = id('skin'), belt = id('belt'), metal = id('metal'), { position: p, skinIndex: si, skinWeight: sw } = o, strap = [], box = [], under = [];
  for (let i = 0; i < o.count; i++) if ([0, 1, 2, 3].some((k) => si[i * 4 + k] === WATCH_BONE && sw[i * 4 + k] > 0)) (mat[i] === belt ? strap : mat[i] === metal ? box : mat[i] === skin ? under : []).push(i);
  if (!under.length) return o;
  const nearest = (x, y, z) => { let best = 1e9, at = 0; for (const j of under) { const d = (x - p[j * 3]) ** 2 + (y - p[j * 3 + 1]) ** 2 + (z - p[j * 3 + 2]) ** 2; if (d < best) { best = d; at = j; } } return at; };
  const follow = (i, j) => { for (let k = 0; k < 4; k++) { si[i * 4 + k] = si[j * 4 + k]; sw[i * 4 + k] = sw[j * 4 + k]; } };
  for (const i of strap) follow(i, nearest(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]));
  if (box.length) { const c = [0, 1, 2].map((a) => box.reduce((s, i) => s + p[i * 3 + a], 0) / box.length), j = nearest(...c); for (const i of box) { follow(i, j); seat(o, i, c); } }
  return o;
}

function parse(buf) {
  const head = new DataView(buf);
  if (head.getUint32(0, true) !== 0x504f4550) throw new Error('not a PEOP file');   // "PEOP"
  const jl = head.getUint32(8, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, jl)));
  const base = 12 + jl, mats = json.materials;
  const lods = json.lods.map((L) => {
    const n = L.verts, o = L.off, f = (c) => base + c;
    const position = new Float32Array(buf.slice(f(o.position), f(o.position) + n * 12));
    const n8 = new Int8Array(buf, f(o.normal), n * 4), normal = new Float32Array(n * 3);
    const c8 = new Uint8Array(buf, f(o.color), n * 4), color = new Float32Array(n * 3);
    const m8 = new Uint8Array(buf, f(o.mat), n);
    const si8 = new Uint8Array(buf, f(o.skinIndex), n * 4), sw8 = new Uint8Array(buf, f(o.skinWeight), n * 4);
    const color2 = new Float32Array(n * 3), surf = new Float32Array(n * 4), pat = new Float32Array(n * 4), clip = new Float32Array(n).fill(-1);
    const lay = o.uv === undefined ? null : new Uint16Array(buf, f(o.uv), n * 2);   // where each point of a garment lies on the fold map
    const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = n8[i * 4] / 127, y = n8[i * 4 + 1] / 127, z = n8[i * 4 + 2] / 127, l = Math.hypot(x, y, z) || 1;
      normal[i * 3] = x / l; normal[i * 3 + 1] = y / l; normal[i * 3 + 2] = z / l;
      color[i * 3] = SRGB[c8[i * 4]]; color[i * 3 + 1] = SRGB[c8[i * 4 + 1]]; color[i * 3 + 2] = SRGB[c8[i * 4 + 2]];
      const m = mats[m8[i]] || mats[0];
      color2[i * 3] = m.c2[0]; color2[i * 3 + 1] = m.c2[1]; color2[i * 3 + 2] = m.c2[2];
      for (let k = 0; k < 4; k++) { surf[i * 4 + k] = m.surf[k]; pat[i * 4 + k] = m.pat[k]; skinIndex[i * 4 + k] = si8[i * 4 + k]; skinWeight[i * 4 + k] = sw8[i * 4 + k] / 255; }
      if (lay && m.pat[0] >= 18) { pat[i * 4 + 1] = lay[i * 2] / 65535; pat[i * 4 + 2] = lay[i * 2 + 1] / 65535; }   // (heroshader.js)
    }
    const index = n > 65535 ? new Uint32Array(L.tris * 3) : new Uint16Array(L.tris * 3);
    const i16 = new Uint16Array(buf.slice(f(o.index), f(o.index) + L.tris * 6));
    index.set(i16);
    // (the hands are modelled open: close the fingers so they can hold a gun, or hang relaxed when empty; a hero's finger bones do that)
    const out = { position, normal, color, color2, surf, pat, clip, skinIndex, skinWeight, index, count: n };
    return json.fitted ? out : json.hero ? wearWatch(out, m8, mats) : gripHands(out);   // (fitted: tools/people/detail has already laid the watch on the wrist)
  });
  return { json, lods };
}
