// Who is in Havana, July 1970. Every person is a LOOK: a few colours plus how they are built and what they wear (see wardrobe.js for all the keys).
// The short colour keys (shirt, pants, skirt, hat …) also colour the cheap low-poly stand-in drawn while a person's real model is being built.

/** A guayabera: the pleated, four-pocket shirt worn out over the trousers. */
const guayabera = (color, color2, extra) => ({ type: 'shirt', color, color2, pattern: 'pleats', neck: 'open', sleeves: 'short', tucked: false, tails: 0.8, ...extra });

/** Uniform tunic details painted on: shoulder straps, a brass badge over the left breast, pocket flaps. */
const tunicZones = (strap, badge) => (x, y, z, nx, ny, nz) => {
  const ax = Math.abs(x);
  if (ny > 0.4 && ax > 0.07 && ax < 0.19 && Math.abs(z) < 0.035 && y > 1.36) return { c: strap };
  if (nz > 0.3 && x > 0.07 && x < 0.108 && y > 1.262 && y < 1.298) return { c: badge, s: [0.3, 0.2, 0.8] };
  if (nz > 0.3 && ax > 0.05 && ax < 0.13 && y > 1.19 && y < 1.215) return { k: 0.7 };
  return null;
};

const POLICE = {
  shirt: '#7d96b4', sleeves: 'long', pants: '#1c2740', belt: '#101010', shoes: '#0e0e0e', police: true, hair: '#17110c',
  top: { type: 'tunic', color: '#7d96b4', sleeves: 'long', neck: 'crew', tucked: true, zones: tunicZones('#1d2a45', '#c9a24f') },
  bottom: { color: '#1c2740', flare: 0.006 },
  hat: { type: 'police', color: '#1c2740', band: '#101010' },
};
const SOLDIER = {
  shirt: '#59693a', sleeves: 'long', pants: '#4b5a2e', belt: '#1a1810', shoes: '#14110c', hair: '#15100c', boots: true,
  top: { type: 'tunic', color: '#59693a', sleeves: 'long', neck: 'crew', tucked: true, zones: tunicZones('#3d4b27', '#c9a24f') },
  bottom: { color: '#4b5a2e' },
  hat: { type: 'cap', color: '#46552a', band: '#2f3a1c' },
};

export const LOOKS = {
  // the player: a lean, broad-shouldered man in his thirties, side-parted hair, an old stained shirt and vintage dark green flares
  // (his real model is assets/people/calvin.pbin.b64, on its own 137-bone skeleton: herobones.js; these colours dress the stand-in and the
  // worker-built fallback: an old, yellowed shirt with the sleeves rolled, dark green flares, brown boots, no hat)
  calvin: {
    skin: '#a87c62', hair: '#1e140e', style: 'slick', beard: 'shadow', eyes: '#3c4a52',
    build: { chest: 1.03, muscle: 0.7, waist: 0.96 }, face: { jaw: 1.06, brow: 1.12, chin: 1.05 },
    top: { type: 'shirt', color: '#a89a72', neck: 'open', sleeves: 'short', tucked: true }, beltOn: true, bottom: { color: '#22301d', flare: 0.02 },
    shoes: '#4a2e1c', boots: true, hat: null, shirt: '#a89a72', pants: '#22301d', belt: '#3a2216',
  },
  police0: { ...POLICE, skin: '#b98260', build: { chest: 1.04, muscle: 0.55 }, face: { jaw: 1.05 } },
  police1: { ...POLICE, skin: '#7a4c32', hair: '#15100c', build: { chest: 1.06, belly: 0.5, shoulders: 1.04 }, face: { jaw: 1.1, nose: 1.08, lips: 1.12 } },
  police2: { ...POLICE, skin: '#dcae88', moustache: true, build: { waist: 0.95, muscle: 0.4 }, face: { nose: 1.05, cheeks: 0.92 } },
  soldier0: { ...SOLDIER, skin: '#b98260', build: { chest: 1.04, muscle: 0.7 } },
  soldier1: { ...SOLDIER, skin: '#7a4c32', moustache: true, build: { shoulders: 1.04, muscle: 0.75 }, face: { jaw: 1.08, brow: 1.1 } },
  soldier2: { ...SOLDIER, skin: '#dcae88', build: { waist: 0.94, muscle: 0.55 }, face: { cheeks: 0.94 } },

  // an older gentleman in a white guayabera and a panama hat
  civ0: {
    skin: '#8d5a3b', hair: '#cfcac0', gray: 0.5, shirt: '#f2efe6', pants: '#8d8878', pleats: true,
    build: { belly: 0.75, waist: 1.08, shoulders: 0.95, muscle: 0.25 }, face: { jaw: 0.96, ears: 1.15, nose: 1.1 },
    top: guayabera('#f1ecdc', '#d8d0bb'), beltOn: false, bottom: { color: '#8a8575', flare: 0.012 }, shoes: '#2a1c14',
    hat: { type: 'fedora', color: '#e9dfc4', band: '#6b5a3a' },
  },
  // a young woman in a red polka-dot dress
  civ1: {
    skin: '#e0b48c', shirt: '#c8102e', skirt: '#c8102e', style: 'long', hair: '#3a2216', female: true, sleeves: 'short',
    build: { bust: 1.05, waist: 0.96 }, face: { eyeSize: 1.06 },
    top: { type: 'shirt', color: '#c8102e', color2: '#f4eee2', pattern: 'dots', pat: [0.032, 0.28, 1], sleeves: 'short', neck: 'boat', tucked: true, detail: false },
    skirtSpec: { color: '#c8102e', color2: '#f4eee2', pattern: 'dots', pat: [0.036, 0.28, 1], hem: 0.56, flare: 0.09 }, shoes: '#2a1a14',
  },
  // a workman in a checked short-sleeved shirt, bell-bottom jeans and a straw hat
  civ2: {
    skin: '#c08a62', shirt: '#8aa7c4', pants: '#3b5a86', moustache: true, hat: { type: 'straw', color: '#d9c48e', band: '#2a2a2a' }, build: { chest: 1.03, muscle: 0.5 },
    top: { type: 'shirt', color: '#6f8fb5', color2: '#e3e8ee', pattern: 'plaid', pat: [0.042, 0.3, 0.55], neck: 'open', sleeves: 'short', tucked: true },
    bottom: { color: '#3b5a86', pattern: 'denim', flare: 0.03 }, shoes: '#3a2a1c',
  },
  // a woman in a mustard blouse and a green skirt, hair in a bun
  civ3: {
    skin: '#5c3a24', shirt: '#d9a441', skirt: '#2f6f6a', style: 'bun', hair: '#100c0a', female: true, build: { hips: 1.06, bust: 0.95 }, face: { lips: 1.1, cheeks: 1.05 },
    top: { type: 'shirt', color: '#d9a441', sleeves: 'short', neck: 'v', tucked: true, detail: false }, skirtSpec: { color: '#2f6f6a', hem: 0.58, flare: 0.04 }, shoes: '#4a2418',
  },
  // a slim man in a beret and a teal shirt
  civ4: {
    skin: '#a8714c', shirt: '#3f8f8a', pants: '#2c2c34', hat: { type: 'beret', color: '#2a2a22' }, build: { waist: 0.93, chest: 0.97, muscle: 0.35 }, face: { jaw: 0.94, nose: 1.06 },
    top: { type: 'shirt', color: '#3f8f8a', sleeves: 'short', neck: 'open', tucked: true }, bottom: { color: '#2c2c34', flare: 0.02 }, shoes: '#1c1610',
  },
  // an elderly, bald man in a long-sleeved cream guayabera
  civ5: {
    skin: '#e0b48c', shirt: '#e9e2cf', pants: '#7a6a52', hair: '#8a8a86', style: 'bald', sleeves: 'long',
    build: { belly: 1.0, shoulders: 0.92, muscle: 0.1, waist: 1.1 }, face: { jaw: 0.95, ears: 1.2, nose: 1.12 },
    top: guayabera('#e9e2cf', '#cfc6af', { sleeves: 'long' }), beltOn: false, bottom: { color: '#7a6a52' }, shoes: '#2a1c14',
  },
  // a woman in a pink blouse, a long cream skirt and a red headscarf
  civ6: {
    skin: '#8d5a3b', shirt: '#e8a598', skirt: '#f2e6c9', style: 'long', hair: '#15100c', female: true, hat: { type: 'scarf', color: '#c8102e' }, build: { bust: 1.1, hips: 1.05 },
    top: { type: 'shirt', color: '#e8a598', sleeves: 'short', neck: 'open', tucked: true }, skirtSpec: { color: '#f2e6c9', hem: 0.5, flare: 0.07 }, shoes: '#6a4a2c',
  },
  // a militiaman in olive drab and a cap
  civ7: {
    skin: '#c08a62', shirt: '#596037', pants: '#3b3a2c', sleeves: 'long', hat: { type: 'cap', color: '#596037', band: '#3b3a2c' }, boots: true,
    build: { muscle: 0.8, shoulders: 1.03 }, face: { jaw: 1.08, brow: 1.1 },
    top: { type: 'shirt', color: '#596037', sleeves: 'long', neck: 'open', tucked: true }, bottom: { color: '#3b3a2c' }, shoes: '#1a1510',
  },
  // a young man with an afro, a tropical-print shirt and bell-bottoms
  civ8: {
    skin: '#7b4a30', shirt: '#e9d9a8', pants: '#4a6fa0', hair: '#14100c', style: 'afro', build: { waist: 0.94, muscle: 0.5 }, face: { lips: 1.12, nose: 1.05 },
    top: { type: 'shirt', color: '#e9d9a8', color2: '#c0432a', pattern: 'tropical', pat: [0.05, 0.5, 0.9], neck: 'open', sleeves: 'short', tucked: false, tails: 0.88 }, beltOn: false,
    bottom: { color: '#3d5f92', pattern: 'denim', flare: 0.04 }, shoes: '#3a2a1c',
  },
  // a woman with a high bun in a pale sleeveless top and a navy plaid skirt
  civ9: {
    skin: '#dcae88', shirt: '#f7d9d0', skirt: '#4a4a8a', style: 'bun', hair: '#6a4020', female: true, build: { waist: 0.94, bust: 0.95 }, face: { eyeSize: 1.05 },
    top: { type: 'shirt', color: '#f7d9d0', sleeves: 'tank', neck: 'boat', tucked: true, detail: false },
    skirtSpec: { color: '#3d3d7a', color2: '#9aa0d8', pattern: 'plaid', pat: [0.04, 0.3, 0.7], hem: 0.55, flare: 0.06 }, shoes: '#2a1a14',
  },

  // a businessman in a grey pinstripe suit, a white shirt and a fedora
  civ10: {
    skin: '#dcae88', hair: '#4a4a48', gray: 0.35, moustache: true, shirt: '#f4f1ea', pants: '#4a4c54', sleeves: 'long',
    build: { chest: 1.02, waist: 1.02, muscle: 0.3 }, face: { jaw: 1.02, nose: 1.06 },
    top: { type: 'shirt', color: '#5a5c64', color2: '#8c8e96', pattern: 'pinstripe', pat: [0.03, 0.4, 0.8], sleeves: 'long', neck: 'open', tucked: true },
    bottom: { color: '#4a4c54', pattern: 'pinstripe', pat: [0.03, 0.4, 0.8], flare: 0.012 }, shoes: '#17110c', hat: { type: 'fedora', color: '#6b6860', band: '#2a2a2a' },
  },
  // a young woman in a navy-and-white striped top and a white skirt, hair in a bob
  civ11: {
    skin: '#e0b48c', shirt: '#2b3a67', skirt: '#f3efe4', style: 'bob', hair: '#241810', female: true, build: { bust: 1.0, waist: 0.95, hips: 1.0 },
    top: { type: 'shirt', color: '#2b3a67', color2: '#f3efe4', pattern: 'stripeH', pat: [0.045, 0.5, 1], sleeves: 'short', neck: 'boat', tucked: true, detail: false },
    skirtSpec: { color: '#f3efe4', hem: 0.5, flare: 0.08 }, shoes: '#e8e2d2',
  },
  // a stocky fisherman in a faded vest and a straw hat
  civ12: {
    skin: '#7b4a30', hair: '#bdb8ae', gray: 0.6, shirt: '#d8d2c0', pants: '#8a8066', hat: { type: 'straw', color: '#cdb982', band: '#4a3a24' },
    build: { belly: 0.6, chest: 1.08, muscle: 0.7, shoulders: 1.05 }, face: { jaw: 1.1, nose: 1.1, brow: 1.1 },
    top: { type: 'shirt', color: '#d8d2c0', sleeves: 'tank', neck: 'v', tucked: false, tails: 0.86 }, bottom: { color: '#8a8066', flare: 0.02 }, shoes: '#3a2a1c',
  },
  // an older woman in a flowered housedress, grey hair in a bun
  civ13: {
    skin: '#a8714c', shirt: '#9bb7a4', skirt: '#9bb7a4', style: 'bun', hair: '#bfbcb4', gray: 0.7, female: true, build: { bust: 1.08, waist: 1.08, hips: 1.08, muscle: 0.1 }, face: { cheeks: 1.05, ears: 1.1 },
    top: { type: 'shirt', color: '#9bb7a4', color2: '#f0e4d0', pattern: 'tropical', pat: [0.05, 0.45, 0.9], sleeves: 'short', neck: 'open', tucked: true, detail: false },
    skirtSpec: { color: '#9bb7a4', color2: '#f0e4d0', pattern: 'tropical', pat: [0.05, 0.45, 0.9], hem: 0.46, flare: 0.07 }, shoes: '#3a2a22',
  },
  // a young man in a denim shirt and cream trousers, hair slicked back
  civ14: {
    skin: '#c08a62', hair: '#1b120d', style: 'slick', shirt: '#6f8fb5', pants: '#e6dcc4', sleeves: 'long', build: { muscle: 0.55, waist: 0.94, chest: 1.02 }, face: { jaw: 1.04 },
    top: { type: 'shirt', color: '#5f7fa5', pattern: 'denim', sleeves: 'long', neck: 'open', tucked: true }, bottom: { color: '#e6dcc4', flare: 0.025 }, shoes: '#3a2418',
  },
  // a woman in a yellow polka-dot sleeveless dress and a teal headscarf
  civ15: {
    skin: '#5c3a24', shirt: '#e8c24a', skirt: '#e8c24a', style: 'long', hair: '#0e0a08', female: true, hat: { type: 'scarf', color: '#2f8f8a' }, build: { bust: 1.04, hips: 1.04, waist: 0.95 },
    top: { type: 'shirt', color: '#e8c24a', color2: '#f7efd8', pattern: 'dots', pat: [0.034, 0.3, 1], sleeves: 'tank', neck: 'boat', tucked: true, detail: false },
    skirtSpec: { color: '#e8c24a', color2: '#f7efd8', pattern: 'dots', pat: [0.036, 0.3, 1], hem: 0.54, flare: 0.07 }, shoes: '#2a1a14',
  },
  // a workman in blue overalls and a cap
  civ16: {
    skin: '#8d5a3b', hair: '#17110c', moustache: true, shirt: '#496a95', pants: '#3a5a86', sleeves: 'long', hat: { type: 'cap', color: '#2f2f33', band: '#1c1c20' }, boots: true,
    build: { muscle: 0.75, shoulders: 1.04, chest: 1.04 }, face: { jaw: 1.08 },
    top: { type: 'shirt', color: '#496a95', sleeves: 'long', neck: 'open', tucked: true }, bottom: { color: '#3a5a86', pattern: 'denim', flare: 0.01 }, shoes: '#1a1510',
  },
  // an old widow in a black dress and a black shawl over her hair
  civ17: {
    skin: '#e0b48c', shirt: '#1d1b1a', skirt: '#1d1b1a', style: 'bun', hair: '#cfcac0', gray: 1, female: true, hat: { type: 'scarf', color: '#1a1818' }, build: { bust: 1.02, waist: 1.1, hips: 1.04, muscle: 0.05 }, face: { cheeks: 0.95, ears: 1.15 },
    top: { type: 'shirt', color: '#1d1b1a', sleeves: 'long', neck: 'crew', tucked: true, detail: false }, skirtSpec: { color: '#1d1b1a', hem: 0.38, flare: 0.05 }, shoes: '#0e0c0a',
  },
  // a priest in black with a wide hat
  civ18: {
    skin: '#c08a62', hair: '#9a9894', gray: 0.8, shirt: '#1d1d20', pants: '#1a1a1d', sleeves: 'long', build: { waist: 1.04, shoulders: 0.98, muscle: 0.2 }, face: { jaw: 0.97, nose: 1.04 },
    top: { type: 'shirt', color: '#1d1d20', sleeves: 'long', neck: 'crew', tucked: false, tails: 0.7 }, bottom: { color: '#1a1a1d', flare: 0.004 }, shoes: '#0c0c0e', hat: { type: 'fedora', color: '#1a1a1c', band: '#101012' },
  },
  // a young man in a light green guayabera and a straw hat
  civ19: {
    skin: '#a8714c', hair: '#1b120d', moustache: true, shirt: '#bdd2ae', pants: '#d7ccb0', hat: { type: 'straw', color: '#e2d09a', band: '#6b4a2a' }, build: { muscle: 0.45, chest: 1.02 }, face: { nose: 1.06 },
    top: guayabera('#bdd2ae', '#a6bb98'), beltOn: false, bottom: { color: '#d7ccb0', flare: 0.015 }, shoes: '#3a2a1c',
  },

  // ---- more people (civ20 …): the same streets, a wider crowd
  // an old man in a grey tweed jacket and a flat cap
  civ20: {
    skin: '#c08a62', hair: '#b9b6ae', gray: 0.7, moustache: true, shirt: '#8a8680', pants: '#4a4036', sleeves: 'long', hat: { type: 'cap', color: '#6e6a62', band: '#4a463e' },
    build: { belly: 0.55, shoulders: 0.95, muscle: 0.2 }, face: { jaw: 0.97, ears: 1.12, nose: 1.1 },
    top: { type: 'shirt', color: '#8a8680', color2: '#5e5a54', pattern: 'tweed', sleeves: 'long', neck: 'open', tucked: true }, bottom: { color: '#4a4036', flare: 0.01 }, shoes: '#2a1c14',
  },
  // a young woman in a turquoise sleeveless top and a white skirt, hair in a bob
  civ21: {
    skin: '#a8714c', shirt: '#38a3a0', skirt: '#f4f1e8', style: 'bob', hair: '#17110c', female: true, build: { bust: 1.0, waist: 0.94, hips: 1.02 }, face: { lips: 1.08, eyeSize: 1.05 },
    top: { type: 'shirt', color: '#38a3a0', sleeves: 'tank', neck: 'boat', tucked: true, detail: false }, skirtSpec: { color: '#f4f1e8', hem: 0.52, flare: 0.08 }, shoes: '#b04a3a',
  },
  // a young man with an afro in an orange shirt and black bell-bottoms
  civ22: {
    skin: '#5c3a24', shirt: '#e8782a', pants: '#1f1f24', hair: '#0e0a08', style: 'afro', build: { waist: 0.92, chest: 0.98, muscle: 0.4 }, face: { lips: 1.1, jaw: 0.96 },
    top: { type: 'shirt', color: '#e8782a', sleeves: 'short', neck: 'open', tucked: false, tails: 0.88 }, beltOn: false, bottom: { color: '#1f1f24', flare: 0.045 }, shoes: '#241812',
  },
  // a stout woman in a pink flowered housedress, hair in a bun
  civ23: {
    skin: '#7b4a30', shirt: '#e6a9b8', skirt: '#e6a9b8', style: 'bun', hair: '#15100c', female: true, build: { bust: 1.12, waist: 1.1, hips: 1.1, muscle: 0.1 }, face: { cheeks: 1.08, lips: 1.1 },
    top: { type: 'shirt', color: '#e6a9b8', color2: '#f7ece0', pattern: 'tropical', pat: [0.05, 0.4, 0.9], sleeves: 'short', neck: 'v', tucked: true, detail: false },
    skirtSpec: { color: '#e6a9b8', color2: '#f7ece0', pattern: 'tropical', pat: [0.05, 0.4, 0.9], hem: 0.47, flare: 0.07 }, shoes: '#4a2a22',
  },
  // a man in a straw hat, a white shirt with fine blue stripes and khaki trousers
  civ24: {
    skin: '#e0b48c', hair: '#3a2a1c', shirt: '#f1f0ec', pants: '#b9a77c', sleeves: 'short', hat: { type: 'straw', color: '#d9c48e', band: '#31495f' }, build: { chest: 1.02, muscle: 0.4 },
    top: { type: 'shirt', color: '#f1f0ec', color2: '#6f8fb5', pattern: 'stripeV', pat: [0.04, 0.35, 0.8], sleeves: 'short', neck: 'open', tucked: true }, bottom: { color: '#b9a77c', flare: 0.02 }, shoes: '#4a3220',
  },
  // a woman with long hair in a red and white striped top and a denim skirt
  civ25: {
    skin: '#e0b48c', shirt: '#d63a3a', skirt: '#4a6a96', style: 'long', hair: '#6a3a1c', female: true, build: { bust: 1.02, waist: 0.95, hips: 1.0 }, face: { eyeSize: 1.06 },
    top: { type: 'shirt', color: '#d63a3a', color2: '#f4eee2', pattern: 'stripeH', pat: [0.045, 0.5, 1], sleeves: 'short', neck: 'boat', tucked: true, detail: false },
    skirtSpec: { color: '#4a6a96', pattern: 'denim', hem: 0.5, flare: 0.05 }, shoes: '#6a3a22',
  },
  // a lanky boy in a cap and a green shirt
  civ26: {
    skin: '#8d5a3b', hair: '#17110c', shirt: '#6f9a58', pants: '#555a66', sleeves: 'short', hat: { type: 'cap', color: '#2f4f6a', band: '#1c2a38' }, build: { waist: 0.9, chest: 0.94, shoulders: 0.94, muscle: 0.2 }, face: { jaw: 0.92 },
    top: { type: 'shirt', color: '#6f9a58', sleeves: 'short', neck: 'crew', tucked: false, tails: 0.86 }, bottom: { color: '#555a66', flare: 0.02 }, shoes: '#e8e2d2',
  },
  // a docker, bald, in a grey vest and dark work trousers
  civ27: {
    skin: '#7b4a30', hair: '#17110c', style: 'bald', beard: 'stubble', shirt: '#bfbcb4', pants: '#3a3d44', build: { muscle: 0.85, chest: 1.08, shoulders: 1.06 }, face: { jaw: 1.1, brow: 1.1 },
    top: { type: 'shirt', color: '#bfbcb4', sleeves: 'tank', neck: 'crew', tucked: true }, bottom: { color: '#3a3d44', flare: 0.008 }, shoes: '#1a1510', boots: true,
  },
  // a lady in a lilac dress and a cream headscarf
  civ28: {
    skin: '#dcae88', shirt: '#b8a2d6', skirt: '#b8a2d6', style: 'bob', hair: '#8a5a30', female: true, hat: { type: 'scarf', color: '#f1e8d2' }, build: { bust: 1.04, waist: 0.96 }, face: { cheeks: 1.04 },
    top: { type: 'shirt', color: '#b8a2d6', sleeves: 'short', neck: 'v', tucked: true, detail: false }, skirtSpec: { color: '#b8a2d6', hem: 0.5, flare: 0.07 }, shoes: '#e8e2d2',
  },
  // a grey-haired man in a sky-blue guayabera and a panama
  civ29: {
    skin: '#c08a62', hair: '#c4c0b8', gray: 0.8, shirt: '#a8c6e0', pants: '#6a6a70', hat: { type: 'fedora', color: '#e4dcc4', band: '#3a4a5a' },
    build: { belly: 0.5, muscle: 0.25 }, face: { nose: 1.1, ears: 1.1 }, top: guayabera('#a8c6e0', '#8eaecb'), beltOn: false, bottom: { color: '#6a6a70', flare: 0.012 }, shoes: '#241812',
  },
  // a woman in a maroon beret, a white blouse and a black skirt
  civ30: {
    skin: '#e0b48c', shirt: '#f4f1ea', skirt: '#1f1f24', style: 'long', hair: '#241810', female: true, hat: { type: 'beret', color: '#7a1f2e' }, build: { bust: 1.0, waist: 0.93 }, face: { eyeSize: 1.06, lips: 1.05 },
    top: { type: 'shirt', color: '#f4f1ea', sleeves: 'long', neck: 'open', tucked: true, detail: false }, skirtSpec: { color: '#1f1f24', hem: 0.52, flare: 0.05 }, shoes: '#17110c',
  },
  // a young man in a yellow tropical-print shirt, slicked hair, white bell-bottoms
  civ31: {
    skin: '#5c3a24', hair: '#0e0a08', style: 'slick', shirt: '#e8c24a', pants: '#f0ece0', build: { waist: 0.93, muscle: 0.5 }, face: { lips: 1.1, nose: 1.06 },
    top: { type: 'shirt', color: '#e8c24a', color2: '#2f8f6a', pattern: 'tropical', pat: [0.05, 0.5, 0.9], neck: 'open', sleeves: 'short', tucked: false, tails: 0.88 }, beltOn: false, bottom: { color: '#f0ece0', flare: 0.045 }, shoes: '#e8e2d2',
  },
  // an old woman in a straw hat, a lavender blouse and a long dark-green skirt
  civ32: {
    skin: '#a8714c', shirt: '#c9b8dc', skirt: '#2f4a3a', style: 'bun', hair: '#c4c0b8', gray: 0.9, female: true, hat: { type: 'straw', color: '#d4be86', band: '#6a3a4a' }, build: { bust: 1.06, waist: 1.08, hips: 1.05, muscle: 0.05 }, face: { cheeks: 0.96, ears: 1.12 },
    top: { type: 'shirt', color: '#c9b8dc', sleeves: 'long', neck: 'crew', tucked: true, detail: false }, skirtSpec: { color: '#2f4a3a', hem: 0.4, flare: 0.05 }, shoes: '#2a1c14',
  },
  // a bearded man in a navy cap, a grey shirt and black trousers
  civ33: {
    skin: '#dcae88', hair: '#2a1c12', beard: 'stubble', shirt: '#8e9298', pants: '#1f1f24', sleeves: 'long', hat: { type: 'cap', color: '#1f2c4a', band: '#141c30' }, build: { chest: 1.03, muscle: 0.55 }, face: { jaw: 1.06 },
    top: { type: 'shirt', color: '#8e9298', sleeves: 'long', neck: 'open', tucked: true }, bottom: { color: '#1f1f24', flare: 0.015 }, shoes: '#17110c',
  },
  // the gunsmith of the Armería El Cazador (armeria.js), grey and moustached, his shirt sleeves rolled up
  gunsmith: {
    skin: '#c08a62', hair: '#77736c', gray: 0.1, moustache: true, shirt: '#d8d0b8', pants: '#4a4238', build: { belly: 0.45, chest: 1.04, muscle: 0.4 }, face: { nose: 1.08, jaw: 1.04, ears: 1.05 },
    top: { type: 'shirt', color: '#d8d0b8', sleeves: 'short', neck: 'open', tucked: true }, bottom: { color: '#4a4238', flare: 0.01 }, shoes: '#2a1c14',
  },
};
export const CIVILIANS = Object.keys(LOOKS).filter((k) => k.startsWith('civ'));
