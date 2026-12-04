// The ground under everything. By default the world is flat sea-level Havana; island.js swaps in the real terrain.
// Cars, the player and the camera ask here for the height, the slope and whether a spot is open water.
export const ground = {
  y: () => 0,
  /** Slope (rise over run) towards +x and +z. */
  gx: () => 0,
  gz: () => 0,
  /** Deep water: nothing on wheels or on foot goes there. */
  blocked: () => false,
  set(impl) { Object.assign(this, impl); },
};
