// All the talking in Isla Roja lives in this file. To add a line, add an object to a list: no other code has to change.
//
//   { who: 'HANDLER', text: 'Keep your head down, Calvin.' }
//
//   who     the speaker (a key of SPEAKERS below: the tag, the colour and the voice come from there)
//   text    what is said. {district} {vehicle} {a_vehicle} are filled in from the game ("Habana Vieja", "'57 sedan", "a '57 sedan")
//   when    optional: 'car' (only when the player is in a vehicle) or 'foot' (only on foot)
//   mode    optional: 'morse' sends the line as beeps (encrypted comms); otherwise it is spoken by the browser's text-to-speech voice
//   clip    optional: 'audio/handler_01.ogg': a recording, played through the radio filter. If the file is missing the text-to-speech is used.
//   hold    optional: seconds to keep the subtitle on screen after it has been typed (default depends on its length)
//
// A list holds alternatives: the game picks one at random and avoids repeating the last. Put several in every list.
//
// Where each table is used:
//   SCANNER   police radio when the heat changes (comms.js, scanner())
//   MISSIONS  per operation, by title: start / steps[n] / warn / win / fail.<reason>  (steps[n] plays when step n begins)
//   GENERIC   mission lines for any operation: suspicion, time and cargo warnings, betrayal, the passage milestones
//   BARKS     short shouts above people's heads: officers who spot Calvin or take cover, pedestrians who run from gunfire

// Speakers: the colour of the tag; slot = which of the computer's installed voices they get (different slots, different voices);
// pitch (0.1–2) and rate (0.5–1.6) shape that voice; cps = how fast the subtitle types; kind = 'radio' (keyed with a squelch) or 'street'.
export const SPEAKERS = {
  HANDLER:     { color: '#f2c14e', slot: 0, pitch: 0.8,  rate: 0.95, cps: 17, kind: 'radio' },
  'HAVANA PD': { color: '#7fb2ff', slot: 1, pitch: 0.95, rate: 1.1,  cps: 19, kind: 'radio' },
  ARMY:        { color: '#9fd18b', slot: 2, pitch: 0.7,  rate: 1.1,  cps: 19, kind: 'radio' },
  CONTACT:     { color: '#6fe0c0', slot: 3, pitch: 1.1,  rate: 1.0,  cps: 17, kind: 'radio' },
  CALVIN:      { color: '#efe3c6', slot: 4, pitch: 0.9,  rate: 0.95, cps: 16, kind: 'radio' },
  OFFICER:     { color: '#8fbaff', slot: 1, pitch: 0.9,  rate: 1.2,  cps: 18, kind: 'street' },
  SOLDIER:     { color: '#9fd18b', slot: 2, pitch: 0.75, rate: 1.2,  cps: 18, kind: 'street' },
  CIVILIAN:    { color: '#efe3c6', slot: 5, pitch: 1.2,  rate: 1.15, cps: 18, kind: 'street' },
};

// ---------------------------------------------------------------- police scanner
// Played when the wanted level rises. The district and the vehicle are the player's own.
export const SCANNER = {
  noticed: [ // one star: somebody has noticed
    { who: 'HAVANA PD', text: 'All units, suspect spotted near {district}. Keep your eyes open.' },
    { who: 'HAVANA PD', text: 'Car six, a man matching the description in {district}. Check it out.' },
    { who: 'HAVANA PD', when: 'car', text: 'All units, suspect driving {a_vehicle} near {district}. Check vehicles.' },
    { who: 'HAVANA PD', when: 'car', text: 'Unit four, {a_vehicle} acting suspicious in {district}. Stop and question the driver.' },
    { who: 'HAVANA PD', when: 'foot', text: 'Dispatch to all patrols: suspect on foot in {district}. Dark hat, white shirt.' },
  ],
  chase: [ // two stars: the patrols chase
    { who: 'HAVANA PD', text: 'Suspect is running! All units to {district}, pursuit authorised.' },
    { who: 'HAVANA PD', when: 'car', text: 'Pursuit! Suspect in {a_vehicle}, heading through {district}. Cut him off!' },
    { who: 'HAVANA PD', when: 'foot', text: 'Suspect on foot in {district}. Close the streets. Nobody leaves.' },
    { who: 'HAVANA PD', text: 'Shots reported in {district}. Officers are to draw. I repeat, draw.' },
  ],
  heli: [ // three stars: helicopter
    { who: 'HAVANA PD', text: 'Air unit, you are cleared over {district}. Light him up.' },
    { who: 'HAVANA PD', text: 'Two officers down in {district}. Every unit in the city, converge on that position.' },
    { who: 'HAVANA PD', when: 'car', text: 'The helicopter has the {vehicle}. Do not lose it, whatever it takes.' },
  ],
  army: [ // four stars
    { who: 'ARMY', text: 'Army command to all units: the city is under military authority. {district} is sealed.' },
    { who: 'ARMY', text: 'Gunships and armour are moving on {district}. Shoot on sight.' },
  ],
  war: [ // five stars
    { who: 'ARMY', text: 'Total mobilisation. Every soldier in Havana to {district}. This ends tonight.' },
    { who: 'ARMY', text: 'Tanks are rolling into {district}. Leave nothing standing.' },
  ],
  searching: [ // they have lost sight of him
    { who: 'HAVANA PD', text: 'We lost him. Last seen in {district}. Sweep the side streets.' },
    { who: 'HAVANA PD', when: 'car', text: 'Lost visual on the {vehicle}. Check the alleys around {district}.' },
    { who: 'HAVANA PD', text: 'Suspect is hiding somewhere in {district}. Keep the cordon tight.' },
  ],
  calm: [ // the heat is gone
    { who: 'HAVANA PD', text: 'All units, stand down. Suspect not located. Resume normal patrols.' },
    { who: 'HAVANA PD', text: 'Dispatch: call off the search in {district}. He is gone.' },
  ],
  swapped: [ // changed cars
    { who: 'HAVANA PD', text: 'He switched vehicles. Repeat, suspect has switched vehicles. Description unknown.' },
  ],
};

// ---------------------------------------------------------------- the operations
// Keyed by mission title. `start` plays when the operation begins (after the briefing paper); steps[n] when step n begins.
export const MISSIONS = {
  'THE DEAD MAN WALKS': {
    start: [{ who: 'HANDLER', mode: 'morse', text: 'Calvin Hale is dead. Keep it that way.' }, { who: 'HANDLER', text: 'Take the car. Nobody looks twice at a taxi.' }],
    steps: {
      1: [{ who: 'HANDLER', text: 'The monument in the Plaza Central. The package is under the bench by its steps. Slow and easy.' }],
      3: [{ who: 'HANDLER', text: 'You have it. Now the cathedral. Do not look nervous.' }],
    },
    warn: [{ who: 'HANDLER', text: 'People are watching you, Calvin. Ease off the gas.' }],
    win: [{ who: 'CONTACT', text: 'Right on time. The dead man delivers.' }, { who: 'HANDLER', text: 'One down. Get some rest.' }],
    fail: { arrest: [{ who: 'HANDLER', text: 'They have him. Burn the file.' }] },
  },
  'HARBOUR RUM': {
    start: [{ who: 'CONTACT', text: 'Warehouse in the port quarter. Bottles are fragile, so are my friends.' }],
    steps: { 1: [{ who: 'CONTACT', text: 'Load up and take the long way round. The buyer is in Chinatown.' }] },
    warn: [{ who: 'CONTACT', text: 'You are shaking the crates, amigo. Drive like a priest.' }],
    win: [{ who: 'CONTACT', text: 'Not a bottle broken. You are good at this.' }],
    fail: { cargo: [{ who: 'CONTACT', text: 'Broken glass. A whole night of rum. You owe me.' }] },
  },
  'THE SHADOW': {
    start: [{ who: 'HANDLER', text: 'Black sedan, leaving the Plaza. Stay behind him. Not too close.' }],
    warn: [{ who: 'HANDLER', text: 'Back off! He is checking his mirror.' }],
    win: [{ who: 'HANDLER', text: 'Good. Now we know where he sleeps.' }],
    fail: { spotted: [{ who: 'HANDLER', text: 'He made you. Walk away, Calvin.' }], lost: [{ who: 'HANDLER', text: 'You lost him. Pity.' }] },
  },
  'THE POSTMAN': {
    start: [{ who: 'HANDLER', text: 'Three envelopes, three addresses. The clock is already running.' }],
    steps: { 2: [{ who: 'HANDLER', text: 'One delivered. The harbour next.' }], 4: [{ who: 'HANDLER', text: 'Last one. Parque de la Fraternidad.' }] },
    warn: [{ who: 'HANDLER', text: 'Hurry, Calvin. Time is thinning out.' }],
    win: [{ who: 'CONTACT', text: 'Nobody will remember the postman. Perfect.' }],
  },
  'SHIFT CHANGE': {
    start: [{ who: 'CONTACT', text: 'The guards change at six. Eight seconds to load. Not nine.' }],
    steps: { 2: [{ who: 'HANDLER', text: 'Alarm! Every cop in the district is coming. Lose them and get home.' }] },
    warn: [{ who: 'HANDLER', text: 'They are close, Calvin. Break line of sight!' }],
    win: [{ who: 'HANDLER', text: 'You made it. Eight seconds well spent.' }],
  },
  'PAPERS': {
    start: [{ who: 'CONTACT', text: 'The photographer is jumpy. Do not attract attention, or the deal is off.' }],
    warn: [{ who: 'CONTACT', text: 'Everyone is staring at you. Another mistake and I am gone.' }],
    win: [{ who: 'CONTACT', text: 'The papers are good. Better than good.' }],
    fail: { noticed: [{ who: 'CONTACT', text: 'Too many eyes. The deal is off. Do not call me again.' }] },
  },
  'THE LAUNCH': {
    start: [{ who: 'CONTACT', text: 'A launch will drop crates at dusk by the Malecón rocks. You never saw it.' }],
    steps: { 1: [{ who: 'HANDLER', text: 'Crates aboard. The police have noses. Take them to the harbour.' }] },
    warn: [{ who: 'HANDLER', text: 'Hot cargo, Calvin. They notice you faster.' }],
    win: [{ who: 'CONTACT', text: 'The sea gave, and you carried. Good.' }],
  },
  'THE LAST BOAT': {
    start: [{ who: 'HANDLER', mode: 'morse', text: 'This is the last one.' }, { who: 'HANDLER', text: 'Get your papers and get to the ferry. The city is looking for you.' }],
    steps: { 2: [{ who: 'HANDLER', text: 'You have the papers. Clock is running. Ferry terminal, east side of the harbour!' }] },
    warn: [{ who: 'HANDLER', text: 'Do not stop for anything. The boat leaves without you.' }],
    // no win line here: finishing it fills the passage fund, and GENERIC.passage below plays instead
    fail: { time: [{ who: 'HANDLER', text: 'It sailed. There will not be another.' }] },
  },
};

// ---------------------------------------------------------------- lines for any operation, and the story's big moments
export const GENERIC = {
  suspicion: [ // the suspicion meter climbs during an operation
    { who: 'HANDLER', text: 'You are drawing eyes, Calvin. Calm down.' },
    { who: 'CONTACT', text: 'Everybody is looking at you. Slow down.' },
  ],
  alarm: [ // it climbs a lot
    { who: 'HANDLER', text: 'Police are on to you! Break away or abort!' },
  ],
  time: [{ who: 'HANDLER', text: 'Thirty seconds, Calvin. Move it.' }],
  cargo: [{ who: 'CONTACT', text: 'The cargo is in bad shape. Gently!' }],
  betray: [ // Calvin hurts bystanders or police in the middle of an operation: the people who trust him react
    { who: 'CONTACT', text: 'You shot people? We had a deal. I never met you.' },
    { who: 'HANDLER', text: 'Blood on the Plaza Central. That was not the job, Calvin.' },
    { who: 'CONTACT', text: 'You bring the police down on us? We are finished.' },
  ],
  halfway: [{ who: 'HANDLER', text: 'Half your passage money is in. Do not get greedy now.' }],
  passage: [ // $6,500 in the passage fund
    { who: 'HANDLER', mode: 'morse', text: 'Six thousand five hundred.' },
    { who: 'HANDLER', text: 'That is the passage money, Calvin. The boat is yours.' },
    { who: 'CALVIN', text: 'Adiós, Havana. The dead man is going home.' },
  ],
  fail: {
    arrest: [{ who: 'HANDLER', text: 'They have taken you in. We will not be coming.' }],
    killed: [{ who: 'HANDLER', text: 'Calvin? Calvin, answer me.' }],
    wrecked: [{ who: 'HANDLER', text: 'The car is scrap. Walk away from it.' }],
  },
};

// ---------------------------------------------------------------- barks: short shouts above people's heads
export const BARKS = {
  spot:   { who: 'OFFICER',  lines: ['¡Alto ahí!', 'That is him!', '¡Es él! ¡Ahí está!', 'Stop right there!', 'Hands where I can see them!'] },
  cover:  { who: 'OFFICER',  lines: ['Taking fire!', '¡Cúbranse!', 'Get down!', 'He is shooting!', '¡Me dio!'] },
  soldier:{ who: 'SOLDIER',  lines: ['Contact!', '¡Fuego!', 'Target acquired!', 'Open fire!'] },
  flee:   { who: 'CIVILIAN', lines: ['¡Ay, Dios mío!', '¡Disparos!', 'Run!', '¡Corran!', '¡Una pistola!', '¡Policía!'] },
  hit:    { who: 'CIVILIAN', lines: ['¡Animal!', 'Watch it!', '¡Cuidado!', 'Are you crazy?!'] },
};
