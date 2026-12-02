# Isla Roja — Havana, 1970

A driving-first action game in a browser tab, set in Havana in July 1970. Calvin Hale is officially dead and has one week to stay unnoticed, earn his passage out and decide who he is willing to betray to get it.

**Play in your browser:** https://vedrunn.github.io/isla-roja/

## Controls

| Key | Action |
|---|---|
| W A S D | walk · drive. **S** brakes, then reverses once you stop |
| Mouse | look around (click the game once to capture it) · **right** aim · **left** shoot |
| Shift · Space · Ctrl | run · jump (handbrake in a car) · crouch (press once) · wheelie on a bike (press once, hold W) |
| F | get in / out of a car |
| E (on foot) | use the gun shop or the hospital when standing in their marker |
| E / Q | shift up / down in a **manual** car (every car is either manual or automatic) |
| Tab (hold) or 1–7 | weapon wheel: fists, pistol, revolver, Tommy gun, shotgun, AK-47, sniper |
| R | reload on foot · reset the car |
| Enter | start a mission at the gold star |
| C · M · K · F3 · Esc | camera distance · map of the whole island (zoom in for the Havana street plan) · mute · show FPS · pause and settings |
| J · V | subtitles on / off · voice volume (off, low, medium, high); **K** still mutes everything |

**Island map (M):** one map of the whole island; zoom in with the wheel and it turns into the Havana street plan. Drag to move the map, mouse wheel (or **+** / **-**) to zoom, **click** to place a numbered mark (up to eight), **right-click** or click a mark to remove it. The map draws the shortest street route to your marks, with distance and driving time; the same route shows on the minimap and in a small panel beside it. **Space** centres on you, **F** fits the route, **X** clears all marks.

Hold the right mouse button with the sniper rifle for the scope; scroll to zoom. From a car you can shoot with the pistol, revolver or Tommy gun: just click.

## The island

Havana now sits on a whole island: **Cuba shrunk Leonida-style**, 11.4 km long, with the old map you know exactly where the Malecón and the bay are on it.

- **Land:** the Sierra de Guaniguanico with the Viñales mogotes, the Escambray, the Sierra de Cubitas, the Sierra Maestra with Pico Turquino, the Baracoa range and El Yunque; the Zapata swamp, sugar and cattle plains, red nickel earth, Isla de Pinos and the keys of Cayo Coco; beaches along Varadero and the Bay of Pigs. Terrain is streamed in chunks from baked height and colour maps (`assets/island/`).
- **Cities:** Havana (the old map plus Vedado, Miramar, Cerro and 10 de Octubre), **Trinidad** (low colonial town, cobbles, red tile) and **Santiago de Cuba**.
- **Roads:** the Autopista Nacional, Carretera Central, Vía Blanca (through the harbour tunnel from La Punta), Circuito Sur, Carretera Oriental and La Farola. They are cut into the land, climb with a 10 % grade limit, and traffic and police drive them.
- **Landmarks:** the Estadio Latinoamericano, Plaza de la Revolución, Hotel Nacional, FOCSA, the airport, the Hershey mill, Varadero, the Zapata crocodile, Playa Girón, Torre Iznaga, Presidio Modelo, Pico Turquino, the Granma, Moncada, the Basílica del Cobre, Gran Piedra, Guantánamo Bay, Cayo Coco and a Camagüey ranch.
- **Map:** **M** opens the one big island map, with Havana inside it; zoom in to the street plan, click to mark places and get a route.

## The game

- **World:** central Havana traced from a map of the real city, one pixel of the map to one metre: the Malecón curving round to the Castillo de la Punta, the Paseo del Prado with its palm median, Habana Vieja's tilted grid of narrow cobbled streets down to the harbour avenue and the Plaza Vieja, Centro Habana and Chinatown to the west with the Capitolio, Parque Central and the Parque de la Fraternidad, the piers and the Terminal de Ferris on the bay. Across the water: El Morro, La Cabaña, Casablanca and the Cristo. Crosswalks, street lights and medians follow each street whatever way it runs. The map (**M**) shows all of it; drag it, zoom it and click it to place numbered marks (up to eight). The game works out the closest route along the streets from you to the first mark, then on to the next, and draws it on the map and the minimap.
- **Places:** the **Calixto García hospital** in Centro Habana (die and you wake up there with a small bill; **E** at the green marker treats wounds for $25) and the **El Cazador gun shop** in Habana Vieja (**E** at the gold marker). You start with fists and a pistol; the other weapons and all ammunition are bought with **cash**, which comes from missions and from your victims' pockets. Closed to you while you are wanted.
- **Cars:** the Havana taxi, '57 sedan, '55 coupé, '57 convertible, '69 muscle car and the PNR police sedan, each with its own engine, gearing, brakes and grip. Five gears for regular cars, six for the muscle car. Two motorcycles you can ride, built so the whole machine leans into turns: a chopper with ape-hanger bars (hands up on the grips) and a Harley-type roadster. CTRL pops a wheelie (hold W in a low gear to keep it), and a hard crash throws the rider off (all in `vehicles.js`).
- **Traffic:** drivers follow rounded corners through each junction, slow down for them, give way at crossings (the car that would arrive first goes first), go round a stopped car, and no longer pile into walls. Parked cars sit against the kerb. Reverse tops out around 27 km/h. A wrecked car smokes and burns, then blows up nine seconds later: get out of it.
- **People:** animated characters for you, the police, pedestrians and drivers.
- **Wanted stars:** what you do decides how hard the city hits back. ★ shots fired, a pedestrian run over, a stolen car: any patrol car that has you in sight gives chase with its siren on, does not give up at the first corner, and arrests you if you stop. ★★ an officer attacked or a few people dead: patrols chase and officers draw. ★★★ a real shootout (two officers down, or a massacre): a **police helicopter** and armed officers everywhere. ★★★★ the shootout goes on: the **army** arrives with trucks, jeeps, soldiers and a gunship. ★★★★★ all-out war: **tanks**, two gunships and a stream of soldiers, still very hard to survive but no longer hopeless (fewer troops, tanks and gunships than before, slower reloads and thinner fire). Helicopters are slow, heavy machines that swing round the block in wide curves rather than darting after you, so a fast car can outrun them. Stars blink when they have lost you; heat only cools down while nobody can see you. Lose them by breaking line of sight, hiding in a green **REFUGIO**, or switching to a car you have not used in the chase. Helicopters can be shot down.
- **Shooting:** headshots kill in one shot, bullets pass through car windows and hit the drivers, and everyone can be killed. The police shoot back.
- **Missions:** eight, with win and fail states, then an ending.
- **Time of day:** a real 24-hour clock at the top left (a day lasts 30 minutes of play; the game starts at 09:00 and the hour is saved). The sun and moon cross the sky, with dawn and dusk colours, stars, street lamps, lit windows and headlights after dark. Add `?time=22:30` to start at an hour and `?daylen=10` to make a day last 10 minutes (`?daylen=0` freezes the clock).
- **HUD:** compact, in one column at the top right so nothing overlaps: the date and passage, the stars, the weapon panel (picture, clip, health and the seven weapon slots) and the mission card; the clock is small at the top left. The look is leather and brass (the "bullet belt"): every round in the magazine is a cartridge. The weapon wheel (**Tab**) and the gun shop use the same gun pictures, which are renders of real 3D models of the weapons (a 1911, a revolver, a Thompson with a drum, a pump shotgun, an AK, a scoped bolt-action rifle, a clenched fist in a shirt cuff with a gold cufflink), built in code and drawn once at start-up. In the player's hands the same models are animated: the slide, bolt, pump, hammer, trigger and revolver cylinder really move, the empty cases fly out of the ejection port and bounce on the ground, and each gun has its own reload (the pistol and AK drop the old magazine, take a fresh one from the belt, seat it, slap it home and rack the action; the revolver swings its cylinder out, dumps the cases and loads six rounds; the shotgun takes shells one at a time; the bolt-action rifle works its bolt) with the left hand placed on the gun by IK. Pistols are carried at the low ready, long guns across the body.
- **Sound:** every weapon has its own shot, built the way a real one is: the muzzle crack (and a rifle's supersonic snap), the burst of gas, the low thump and the rolling tail, driven through a clipper so it hits hard, in three slightly different takes. Around it: echoes bouncing off the buildings, brass ringing on the road, the pump of the shotgun and the bolt of the sniper rifle, and a metal click when you pull the trigger on an empty gun. Reload, draw and punch sounds too.
- **Cars and their drivers:** every police car has an officer at the wheel (a real uniformed man, not a random civilian). Take a car by force and the **driver's door is yanked open** (a real hinged door, cut out of the car's own mesh, that swings on a spring and stops against its check strap), the driver is hauled across the seat and thrown out of it, flies a few metres, lands on the road, gets up and runs away (a policeman draws and fights instead); the door slams shut once you are in. Getting in or out of any car opens and shuts the door too. The median strips on the Prado and the big avenues are low kerbs you can drive straight over.
- **Dying:** nobody just falls over. `deaths.js` plays one of eleven falls, picked from what hit them, where, and how hard: they topple stiff, crumple at the knees, clutch the wound and sink to the ground, double up around a gut shot, drop to a sit and slump, spin and fall, are thrown back by a shotgun or an explosion, are flung over a car's bonnet, tumble, or fall face-first without breaking the fall (a headshot drops them like a puppet whose strings were cut). The poses are keyframed on the 21-bone skeleton and joined by smooth splines, a spring layer makes the limbs and head lag and settle, the body slides along the ground with the momentum of the blow, and the fall ends in a last twitch. Bodies stay down; a man who was only knocked over gets up. The same system kills you: you go down in slow motion with a red-washed screen before the WASTED card.
- **Motorbikes and falling off them:** a rider who is shot is not left sitting on the saddle. He comes off the bike carrying its speed, in one of five falls picked from the speed and the direction of the hit (`riders.js`, `ride*` in `deaths.js`): thrown over the handlebars and sliding on his belly, launched into a cartwheeling tumble, flipped off the back, knocked sideways and dragged along the road, or (at a crawl) slumping and sliding off. The seated figure on the bike is swapped for a real one at the same spot and speed, the bike goes over on its side and scrapes along the road throwing sparks and dust, and the rider skids to a stop kicking up dust. Crash your own bike hard and the same falls throw **you** (you take damage, lie stunned and get up again); haul a rider off a bike you steal and he is yanked off on your side and runs away. Shoot or hit a man again while he is on the ground and he jolts, slides, and if the blow kills him he drops back and goes limp.
- **Fists and feet:** with no gun in your hand **left click** throws a combo (`melee.js`): jab, cross, hook, then a finisher (uppercut, front kick or roundhouse). You hold a boxer's guard, each blow is a keyframed move on the whole skeleton (hips turn, shoulders and the back leg drive it, the weight shifts), moves blend into one another so keeping the button down chains them smoothly, you step in to the man you are hitting, and he reacts and falls according to the blow. A man on the ground is **stamped on**. Anyone who has gone down, alive or dead, can now be hit with fists, feet and bullets (they take the shot where they lie).
- **Blood:** a bullet sprays blood out of the wound and out of the far side, with a drifting red mist; droplets fly in arcs, land as splatters and streaks on whatever is under them, and a dead body **bleeds out into a pool** that spreads for about twenty seconds and slowly darkens as it dries (`fx.js`). Hit hard and blood lands on the lens as well: wet blots with drips and flung droplets that slide down and dry (`screenfx.js`). Below 38 health the edges of the screen flash red with a heartbeat that speeds up as you get closer to dying.
- **Exhaust and tyres:** every running car puffs smoke from its tailpipes (thicker and darker when you floor it, thin when cruising, a cold-start puff when you climb in), a hurt engine smokes under the bonnet and a wrecked one burns black. Tyres smoke when they spin, slide sideways, lock up under hard braking or the handbrake, and leave **black skid marks** on the ground wherever they do (`fx.js`).

- **Dialogue and radio:** a typewriter banner at the bottom of the screen (a page from a spy dossier, with a speaker tag such as `[HANDLER]`, `[HAVANA PD]`, `[CONTACT]`, `[CALVIN]`) types out what people say, and they say it out loud. The police scanner calls out your district and your vehicle as the heat rises; the handler and contacts brief you, warn you mid-mission, and react when you shoot people while an operation is running and when the $6,500 passage fund is complete; officers and pedestrians shout above their heads. Speech is real text-to-speech (`radio.js`, the browser's own voices: each speaker gets a different installed voice, and Spanish shouts use a Spanish voice if the computer has one), keyed with a radio squelch. Encrypted lines are sent as morse beeps. A line can point at a recording (`clip: 'audio/handler_01.ogg'`) and it is played through a 1970s AM-radio filter instead.

**Writing lines:** everything people say is in `src/lines.js`. Add an object to a list, for example `{ who: 'HANDLER', text: 'Keep your head down, {district} is hot.' }` (`{district}`, `{vehicle}` and `{a_vehicle}` are filled in from the game; `when: 'car'` or `'foot'` limits a line; `mode: 'morse'` sends it as beeps). Lists hold alternatives and the game picks one at random. The file's header explains every field; mission lines are keyed by mission title. Which voice and pitch each speaker has is in `SPEAKERS` at the top of the same file.

## Graphics

The pause menu (**Esc**) has a graphics setting; keys **1–5** pick **Auto, Low, Medium, High, Ultra** while paused. Auto starts on High and drops a level if the game runs slowly. High and Ultra add bloom, colour grading and smoother edges; Low turns shadows off. `F3` shows the frame rate, draw calls and triangles.

## Run locally

No install or build step: three.js is bundled in `vendor/`.

```
node server.mjs
```

Then open http://localhost:5173 (add `?mute` for no sound, `?gfx=low|medium|high|ultra` to pin the graphics, `?time=HH:MM` to set the hour or `?daylen=minutes` to set the length of a day). Any static file server works too, but ES modules won't load from `file://`.

## Code map

Everything is plain JavaScript in `src/`. Edit a file, refresh the browser.

| File | What it does |
|---|---|
| `main.js` | game loop, states and glue |
| `world.js`, `city.js` | the street plan (`COAST`, `AVENUES` and `DISTRICTS` in `world.js`, with map-pixel coordinates; `ANCHORS` are the places missions use), oriented collision boxes, Havana's buildings, roads and shore |
| `car.js` | driving physics and the car list (`MODELS`); `carkit.js`, `taxi.js`, `classics.js`, `muscle.js`, `police.js` are the car models |
| `humans.js` | the animated people: one body on a 21-bone skeleton, posed in code |
| `player.js`, `camera.js`, `input.js` | on-foot movement, camera (chase, aim, scope), mouse and keys |
| `ejected.js`, `cardoors.js` | drivers hauled out of a stolen car: the pull, the flight, the landing and what they do next; the driver's door on its spring-loaded hinge (`carkit.js` cuts it out of the model, `DOORS` in `car.js` says where it is on each car) |
| `deaths.js`, `fx.js`, `screenfx.js` | the death falls (`FALLS`, keyed poses, splines and a spring layer) for pedestrians, officers and the player, including the five falls off a motorbike; blood, smoke, tyre smoke and skid marks (`Fx`); blood on the lens and the red low-health pulse |
| `riders.js` | riders coming off motorbikes: which fall suits the speed and the hit, the seated figure swapped for a live one, the bike going over on its side |
| `melee.js` | the fist-fighting moves (guard, jab, cross, hook, uppercut, kick, roundhouse, stomp) as keyframed poses blended onto the skeleton |
| `combat.js`, `ballistics.js` | weapons, the wheel and weapon panel, shooting, headshots and glass; the combo and what a blow hits (`combat.js`), bullets that find men lying on the ground (`ballistics.js`) |
| `gunmodels.js`, `guntex.js`, `fist.js`, `weaponrig.js`, `gunicons.js` | `gunmodels.js` builds the seven 3D weapons from bevelled outlines with named moving parts and anchors (slide, hammer, trigger, magazine, cylinder, crane, pump, bolt, charging handle); `guntex.js` draws their finishes (blued and parkerized steel, figured walnut, checkering, bakelite, stamped lettering, and skin and cotton for the fist) with colour, normal and roughness maps; `fist.js` models the fists picture the way the people are built (smooth-union solids meshed with surface nets: knuckles, tendons, veins, creases, a woven cuff with folds); `weaponrig.js` holds them in Calvin's hands: fire and reload animations, left-hand IK, muzzle flash, falling magazines and brass (and `staticGun()` for police and soldiers); `gunicons.js` hands the rendered pictures (and the stat bars) to the HUD, the wheel and the shop |
| `hudstyle.js` | the leather-and-brass HUD look (one block of CSS) |
| `daynight.js` | the 24-hour clock, sun and moon, sky colours, stars, lamps and headlights (`STOPS` sets the look at each sun height) |
| `route.js` | shortest-street routing (Dijkstra over the road graph) and the map marks |
| `ai.js`, `officers.js`, `suspicion.js`, `wanted.js`, `hideouts.js` | traffic, pedestrians, police, suspicion and stars (`HEAT_FOR` in `wanted.js` sets what earns each star), hideouts |
| `response.js` | helicopters, the army (trucks, jeeps, tanks, soldiers), explosions and burning wrecks |
| `places.js`, `havana.js` | the hospital and the gun shop (stock and prices in `STOCK`); the far shore of the harbour, La Punta, street names and what the map draws |
| `missions.js`, `hud.js`, `audio.js` | missions, the 1970s HUD and the pan-and-zoom map, synthesised sound (`GUNS` in `audio.js` is the recipe for each weapon's shot) |
| `comms.js`, `lines.js`, `radio.js` | dialogue: the subtitle banner, scanner, mission radio and barks (`comms.js`); every line of text and the speakers (`lines.js`); text-to-speech, radio squelch, morse and recorded clips (`radio.js`) |
| `graphics.js`, `post.js` | quality presets, post-processing, shadow framing, FPS overlay |

Good starting points: `MODELS` in `car.js` (mass, torque, gearing, grip), `config.js` (handling constants), `MISSIONS` in `missions.js`, `PRESETS` in `graphics.js`, `WEAPONS` in `combat.js`.
