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
  // the player: a lean, broad-shouldered man of about thirty in a cream guayabera and a straw hat
  calvin: {
    skin: '#c98e66', hair: '#1b120d', style: 'slick', moustache: true, beard: 'shadow', eyes: '#3b2616',
    build: { chest: 1.03, muscle: 0.7, waist: 0.96 }, face: { jaw: 1.06, brow: 1.12, chin: 1.05 },
    top: guayabera('#f3eddc', '#d6ccb4'), beltOn: false, bottom: { color: '#2e3037', flare: 0.014 }, shoes: '#4a2e1c',
    hat: { type: 'straw', color: '#e6d3a0', band: '#5a3a24' }, shirt: '#f6f2e6', pants: '#3b3b44', pleats: true,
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
};
export const CIVILIANS = Object.keys(LOOKS).filter((k) => k.startsWith('civ'));
