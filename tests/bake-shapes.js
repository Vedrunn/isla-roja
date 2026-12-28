// Measures the cars: how high each model is along its length, and how wide its cabin, from its own triangles. Writes the text of src/physics/carshapes.js (the page cannot save it: copy what it returns).
// On a page with tests/crash-game.js booted: (await import('/tests/bake-shapes.js')).bake(C, [models])
import * as THREE from 'three';
export async function bake(C, models) {
  const G = C.G, out = {}, CELL = 0.05, STEP = 0.15;
  for (const m of models) {
    C.empty(); let c; try { c = C.car(m, 60, 0, 0, 0); } catch { continue; } const g = c.group; await new Promise((r) => setTimeout(r, 0)); G.advance(5); g.updateMatrixWorld(true);
    const L = c.spec.len / 2, W = c.spec.wid / 2, nx = Math.ceil((W * 2) / CELL), nz = Math.ceil((L * 2) / CELL), H = new Float32Array(nx * nz), up = new THREE.Matrix4().makeRotationY(-c.heading).multiply(new THREE.Matrix4().makeTranslation(-c.x, -g.position.y, -c.z)), A = [0, 1, 2].map(() => new THREE.Vector3());
    g.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh) return; let q = o, seen = true, name = ''; while (q && q !== g) { seen = seen && q.visible; name += `${q.name}/`; q = q.parent; } if (!seen || q !== g || /driver|seat|steer|halo|glow|shadow/i.test(name)) return;
      const M = up.clone().multiply(o.matrixWorld), P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count;
      for (let t = 0; t < n; t += 3) { for (let k = 0; k < 3; k++) A[k].fromBufferAttribute(P, I ? I.getX(t + k) : t + k).applyMatrix4(M); const s = Math.min(400, Math.max(2, Math.ceil((Math.max(A[0].distanceTo(A[1]), A[1].distanceTo(A[2]), A[2].distanceTo(A[0])) / CELL) * 1.5)));
        for (let a = 0; a <= s; a++) for (let b = 0; b <= s - a; b++) { const u = a / s, v = b / s, w = 1 - u - v, x = A[0].x * u + A[1].x * v + A[2].x * w, y = A[0].y * u + A[1].y * v + A[2].y * w, z = A[0].z * u + A[1].z * v + A[2].z * w, i = Math.floor((x + W) / CELL), j = Math.floor((z + L) / CELL); if (i < 0 || j < 0 || i >= nx || j >= nz) continue; if (y > H[j * nx + i] && y < 4) H[j * nx + i] = y; } }
    });
    // along it: the height that at least a fifth of the width reaches (an aerial, a mirror, a wiper do not count)
    const N = Math.round((L * 2) / STEP), top = []; for (let k = 0; k <= N; k++) { const z = (k * L * 2) / N, j0 = Math.max(0, Math.floor((z - STEP / 2) / CELL)), j1 = Math.min(nz - 1, Math.floor((z + STEP / 2) / CELL)); let best = 0; for (let j = j0; j <= j1; j++) { const row = Array.from(H.subarray(j * nx, j * nx + nx)).sort((p, q) => q - p); best = Math.max(best, row[Math.floor(nx * 0.2)]); } top.push(+best.toFixed(2)); }
    const belt = Math.max(top[1], top[top.length - 2], top[Math.round(N * 0.85)]), half = top.map((h, k) => { if (h < belt + 0.2) return 0; const j = Math.min(nz - 1, Math.round((k * L * 2) / N / CELL)); let w = 0; for (let i = 0; i < nx; i++) if (H[j * nx + i] > belt + 0.12) w = Math.max(w, Math.abs((i + 0.5) * CELL - W)); return +w.toFixed(2); });
    out[m] = { belt: +belt.toFixed(2), top, half };
  }
  return Object.entries(out).map(([k, v]) => `  ${k}: { belt: ${v.belt}, top: [${v.top.join(', ')}], half: [${v.half.join(', ')}] },`).join('\n');
}
