// Builds people off the main thread: receives { id, key, level } (a look by name, from looks.js: looks hold functions, which cannot be
// posted), answers with the mesh arrays (transferred, not copied).
import { buildPerson } from './person.js';
import { LOOKS } from './looks.js';

self.onmessage = (e) => {
  const { id, key, level } = e.data;
  try {
    if (!LOOKS[key]) throw new Error('unknown look ' + key);
    const o = buildPerson(LOOKS[key], level);
    const transfer = [];
    for (const k of Object.keys(o)) if (o[k] && o[k].buffer) transfer.push(o[k].buffer);
    self.postMessage({ id, o }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String((err && err.stack) || err) });
  }
};
