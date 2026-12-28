// The paints of the houses (housemodels.js), in linear colour: what Havana had on its walls and shutters, years after the last coat.
export const WALL = {
  ochre: [0.68, 0.42, 0.12], butter: [0.82, 0.64, 0.24], cream: [0.8, 0.68, 0.45], sand: [0.62, 0.48, 0.3], white: [0.78, 0.76, 0.68],
  salmon: [0.74, 0.33, 0.21], coral: [0.66, 0.2, 0.14], rose: [0.72, 0.34, 0.4], terracotta: [0.5, 0.18, 0.09],
  turquoise: [0.12, 0.5, 0.46], sky: [0.27, 0.5, 0.75], blue: [0.12, 0.26, 0.55], mint: [0.38, 0.66, 0.43], green: [0.22, 0.4, 0.22],
  lavender: [0.48, 0.35, 0.6],
};
export const SHUTTER = {
  teal: [0.025, 0.2, 0.24], green: [0.025, 0.13, 0.065], blue: [0.035, 0.1, 0.32], brown: [0.11, 0.045, 0.018],
  white: [0.7, 0.68, 0.6], red: [0.24, 0.035, 0.025], grey: [0.17, 0.2, 0.22], celadon: [0.22, 0.38, 0.28],
};
export const COLOURS_OF = {
  house_colonial: { wall: ['ochre', 'butter', 'turquoise', 'coral', 'sky', 'terracotta', 'mint', 'blue', 'rose'], shutter: ['teal', 'green', 'blue', 'brown', 'white', 'red'] },
  house_deco: { wall: ['rose', 'salmon', 'mint', 'butter', 'sky', 'cream', 'lavender', 'sand'], shutter: ['green', 'teal', 'brown', 'grey', 'white'] },
  house_modern: { wall: ['white', 'cream', 'sky', 'mint', 'butter', 'salmon', 'turquoise', 'green'], shutter: ['white', 'teal', 'grey', 'brown', 'celadon'] },
  house_mansion: { wall: ['cream', 'sand', 'white', 'butter', 'salmon', 'sky', 'mint', 'rose', 'ochre'], shutter: ['green', 'brown', 'blue', 'grey', 'white'] },
  house_palacio: { wall: ['cream', 'white', 'butter', 'salmon', 'sand'], shutter: ['green', 'brown', 'grey', 'blue'] },
  house_palazzo: { wall: ['ochre', 'cream', 'terracotta', 'sand', 'butter'], shutter: ['green', 'blue', 'teal', 'brown'] },
  house_beach: { wall: ['turquoise', 'sky', 'mint', 'butter', 'white', 'coral', 'rose'], shutter: ['white', 'blue', 'red', 'teal', 'celadon'] },
};
