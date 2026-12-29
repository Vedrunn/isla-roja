// Works out, off the game's own thread, which vertices of a mesh are in the same place (shadowweld.js). In: { id, pos (3 numbers a vertex), idx or null }. Out: { id, index, kept, of }: the same triangles in
// the same order, each corner given as the first vertex that is exactly where it is; or no index, where that would save too little.
self.onmessage = ({ data: { id, pos, idx } }) => {
  const n = pos.length / 3, first = new Uint32Array(n), size = 1 << Math.ceil(Math.log2(n * 2)), table = new Int32Array(size).fill(-1), bits = new Uint32Array(pos.buffer, pos.byteOffset, pos.length); let kept = 0, top = 0;
  for (let i = 0; i < n; i++) {
    const x = bits[i * 3], y = bits[i * 3 + 1], z = bits[i * 3 + 2]; let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)); h = (h ^ (h >>> 15)) & (size - 1);
    for (;; h = (h + 1) & (size - 1)) { const j = table[h]; if (j < 0) { table[h] = i; first[i] = i; kept++; break; } if (bits[j * 3] === x && bits[j * 3 + 1] === y && bits[j * 3 + 2] === z) { first[i] = j; break; } }
  }
  if (kept > n * 0.8) return self.postMessage({ id });
  const m = idx ? idx.length : n; for (let i = 0; i < m; i++) { const v = first[idx ? idx[i] : i]; if (v > top) top = v; }
  const index = top < 65535 ? new Uint16Array(m) : new Uint32Array(m); for (let i = 0; i < m; i++) index[i] = first[idx ? idx[i] : i];
  self.postMessage({ id, index, kept, of: n }, [index.buffer]);
};
