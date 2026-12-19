// Scenery that never moves keeps its matrices. three.js works out every object's matrix again each frame it is drawn (its position,
// rotation and scale into a matrix, then that times its parent's), and the scene itself, being "moved" each frame, made it redo every
// world matrix below it too: thousands of street lamps, road signs, road pieces and buildings that have not moved since the island was
// built, ~2.5 ms a frame. Here the scene stays put and each of the scenery's top-level objects is worked out once and then skipped.
//
// What moves inside them moves through instance matrices (lamps and signs knocked over, the grass, the props, the buildings' copies) or by
// being shown and hidden (streaming.js, viewcull.js), never by moving the objects themselves. Anything added under one of them later is
// worked out when it is added (once the code that adds it has placed it).

/** The top-level objects (by name) that are built once and never moved. */
const STATIC = new Set([
  'street lamp', 'road signs', 'roads', 'paint', 'ground', 'hero buildings', 'props', 'grass', 'placeholders', 'capitolio', 'barrio',
  'villa', 'villa terrace', 'quinta', 'quinta ground', 'quinta trees', 'bay bridge', 'docks', 'hangar yard ground', 'safehouse',
]);

const frozen = new WeakSet();

/** Freezes one object (and all below it): its matrices are worked out now, and no longer every frame. */
export function freeze(o) {
  if (frozen.has(o)) return;
  frozen.add(o);
  o.updateMatrixWorld(true);
  o.matrixWorldAutoUpdate = false;
  o.addEventListener('childadded', () => queueMicrotask(() => o.updateMatrixWorld(true)));
}

/** The scene stops being moved, and its static scenery is frozen. Call once the world is built; returns how many objects were frozen. */
export function freezeStatics(scene) {
  scene.matrixAutoUpdate = false; scene.matrix.identity(); scene.matrixWorld.identity();
  let n = 0;
  for (const o of scene.children) if (STATIC.has(o.name)) { freeze(o); o.traverse(() => n++); }
  return n;
}
