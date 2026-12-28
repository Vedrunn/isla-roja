// Scenery that never moves keeps its matrices. three.js works out every object's matrix again each frame it is drawn (its position,
// rotation and scale into a matrix, then that times its parent's), and the scene itself, being "moved" each frame, made it redo every
// world matrix below it too: thousands of street lamps, road signs, road pieces and buildings that have not moved since the island was
// built, ~2.5 ms a frame. Here the scene stays put and each of the scenery's top-level objects is worked out once and then skipped, with
// all that is in it. (three.js's own matrixWorldAutoUpdate = false is not enough: it goes on to work out everything below the object.)
//
// What moves inside them moves through instance matrices (lamps and signs knocked over, the grass, the props, the buildings' copies) or by
// being shown and hidden (streaming.js, viewcull.js), never by moving the objects themselves. When anything is added under one of them later
// (the ground's tiles), all of it is worked out once more, in the next frame drawn. To move one after all: o.updateMatrixWorld(true).

/** The top-level objects (by name) that are built once and never moved. */
const STATIC = new Set([
  'street lamp', 'road signs', 'roads', 'paint', 'ground', 'hero buildings', 'props', 'grass', 'placeholders', 'capitolio', 'barrio',
  'villa', 'villa terrace', 'quinta', 'quinta ground', 'quinta trees', 'bay bridge', 'docks', 'hangar yard ground', 'station ground', 'gun shop ground', 'bank ground', 'safehouse',
  'parks',    // (parks.js: its levels are shown and hidden)
  'greenery', // (the trees, palms and bushes, in tiles: nmworld.js)
]);

// What stands in for a held object's updateMatrixWorld: `once` works everything out and hands over to `still`, which does nothing unless forced.
const workOut = (o) => Object.getPrototypeOf(o).updateMatrixWorld.call(o, true);
function still(force) { if (force) workOut(this); }
function once() { workOut(this); this.updateMatrixWorld = still; }

/**
 * Leaves the matrices of an object and all below it alone, once they have been worked out in the next frame that draws it: however long it is
 * out of the scene until then (viewcull.js), they are right for where it stands. release() lets it move again.
 */
export function hold(o) { o.updateMatrixWorld = once; }
export function release(o) { delete o.updateMatrixWorld; }

/**
 * A thing that is not drawn keeps the matrices it had: three.js works them out for hidden things too (a hidden man: some twenty bones,
 * every frame). `hidden()` says whether it is, each time. Drawn again, it is worked out in that frame; updateMatrixWorld(true), and
 * updateWorldMatrix() (getWorldPosition and the like), work it out all the same.
 */
export function restWhile(o, hidden) {
  o.updateMatrixWorld = function (force) { if (force || !hidden()) Object.getPrototypeOf(this).updateMatrixWorld.call(this, force); };
}

const frozen = new WeakSet();

/** Freezes one object (and all below it) for good: its matrices are worked out now, and no longer every frame. */
export function freeze(o) {
  if (frozen.has(o)) return;
  frozen.add(o);
  const watch = (x) => x.traverse((c) => c.addEventListener('childadded', added)); // (however deep it is added)
  const added = (e) => { watch(e.child); hold(o); };
  watch(o); hold(o); o.updateMatrixWorld();
}

/** The scene stops being moved, and its static scenery is frozen. Call once the world is built; returns how many objects were frozen. */
export function freezeStatics(scene) {
  scene.matrixAutoUpdate = false; scene.matrix.identity(); scene.matrixWorld.identity();
  let n = 0;
  for (const o of scene.children) if (STATIC.has(o.name)) { freeze(o); o.traverse(() => n++); }
  return n;
}
