# Isla Roja — Havana, 1970

A driving-first action game in a browser tab, set in Havana in July 1970. Calvin Hale is officially dead and has one week to stay unnoticed, earn his passage out and decide who he is willing to betray to get it.

**Play in your browser:** https://vedrunn.github.io/isla-roja/

## Controls

| Key | Action |
|---|---|
| W A S D | walk · drive. **S** brakes, then reverses once you stop |
| Mouse | look around (click the game once to capture it) · **right** aim · **left** shoot |
| Shift · Space · Ctrl | run · jump (handbrake in a car) · crouch (press once) |
| F | get in / out of a car |
| E (on foot) | use the gun shop or the hospital when standing in their marker |
| E / Q | shift up / down in a **manual** car (every car is either manual or automatic) |
| Tab (hold) or 1–7 | weapon wheel: fists, pistol, revolver, Tommy gun, shotgun, AK-47, sniper |
| R | reload on foot · reset the car |
| Enter | start a mission at the gold star |
| C · M · K · F3 · Esc | camera distance · map (island map in the country, Havana plan in the city; **T** swaps) · mute · show FPS · pause and settings |

Hold the right mouse button with the sniper rifle for the scope; scroll to zoom. From a car you can shoot with the pistol, revolver or Tommy gun: just click.

## The island

Havana now sits on a whole island: **Cuba shrunk Leonida-style**, 11.4 km long, with the old map you know exactly where the Malecón and the bay are on it.

- **Land:** the Sierra de Guaniguanico with the Viñales mogotes, the Escambray, the Sierra de Cubitas, the Sierra Maestra with Pico Turquino, the Baracoa range and El Yunque; the Zapata swamp, sugar and cattle plains, red nickel earth, Isla de Pinos and the keys of Cayo Coco; beaches along Varadero and the Bay of Pigs. Terrain is streamed in chunks from baked height and colour maps (`assets/island/`).
- **Cities:** Havana (the old map plus Vedado, Miramar, Cerro and 10 de Octubre), **Trinidad** (low colonial town, cobbles, red tile) and **Santiago de Cuba**.
- **Roads:** the Autopista Nacional, Carretera Central, Vía Blanca (through the harbour tunnel from La Punta), Circuito Sur, Carretera Oriental and La Farola. They are cut into the land, climb with a 10 % grade limit, and traffic and police drive them.
- **Landmarks:** the Estadio Latinoamericano, Plaza de la Revolución, Hotel Nacional, FOCSA, the airport, the Hershey mill, Varadero, the Zapata crocodile, Playa Girón, Torre Iznaga, Presidio Modelo, Pico Turquino, the Granma, Moncada, the Basílica del Cobre, Gran Piedra, Guantánamo Bay, Cayo Coco and a Camagüey ranch.
- **Maps:** **M** shows the island map from out in the country and the Havana street plan from inside the city; **T** swaps them.

## The game

- **World:** central Havana traced from a map of the real city, one pixel of the map to one metre: the Malecón curving round to the Castillo de la Punta, the Paseo del Prado with its palm median, Habana Vieja's tilted grid of narrow cobbled streets down to the harbour avenue and the Plaza Vieja, Centro Habana and Chinatown to the west with the Capitolio, Parque Central and the Parque de la Fraternidad, the piers and the Terminal de Ferris on the bay. Across the water: El Morro, La Cabaña, Casablanca and the Cristo. Crosswalks, street lights and medians follow each street whatever way it runs. The map (**M**) shows all of it; click it to place numbered marks (up to eight), click a mark to remove it. Marks also show on the minimap.
- **Places:** the **Calixto García hospital** in Centro Habana (die and you wake up there with a small bill; **E** at the green marker treats wounds for $25) and the **El Cazador gun shop** in Habana Vieja (**E** at the gold marker). You start with fists and a pistol; the other weapons and all ammunition are bought with **cash**, which comes from missions and from your victims' pockets. Closed to you while you are wanted.
- **Cars:** the Havana taxi, '57 sedan, '55 coupé, '57 convertible, '69 muscle car and the PNR police sedan, each with its own engine, gearing, brakes and grip. Five gears for regular cars, six for the muscle car. Also a Fiat-type coupé, the VW Samba van, a Ford Econoline pickup, a 1950s stake truck and city bus, and two motorcycles you can ride: a chopper with ape-hanger bars and a Harley-type roadster (all in `vehicles.js`; bikes lean into turns).
- **Traffic:** drivers follow rounded corners through each junction, slow down for them, give way at crossings (the car that would arrive first goes first), go round a stopped car, and no longer pile into walls. Parked cars sit against the kerb. Reverse tops out around 27 km/h. A wrecked car smokes and burns, then blows up nine seconds later: get out of it.
- **People:** animated characters for you, the police, pedestrians and drivers.
- **Wanted stars:** what you do decides how hard the city hits back. ★ shots fired, a pedestrian run over, a stolen car: the police follow you. ★★ an officer attacked or a few people dead: patrols chase and officers draw. ★★★ a real shootout (two officers down, or a massacre): a **police helicopter** and armed officers everywhere. ★★★★ the shootout goes on: the **army** arrives with trucks, jeeps, soldiers and a gunship. ★★★★★ all-out war: **tanks**, three helicopters and a stream of soldiers, almost impossible to survive. Stars blink when they have lost you; heat only cools down while nobody can see you. Lose them by breaking line of sight, hiding in a green **REFUGIO**, or switching to a car you have not used in the chase. Helicopters can be shot down.
- **Shooting:** headshots kill in one shot, bullets pass through car windows and hit the drivers, and everyone can be killed. The police shoot back.
- **Missions:** eight, with win and fail states, then an ending.

## Graphics

The pause menu (**Esc**) has a graphics setting; keys **1–5** pick **Auto, Low, Medium, High, Ultra** while paused. Auto starts on High and drops a level if the game runs slowly. High and Ultra add bloom, colour grading and smoother edges; Low turns shadows off. `F3` shows the frame rate, draw calls and triangles.

## Run locally

No install or build step: three.js is bundled in `vendor/`.

```
node server.mjs
```

Then open http://localhost:5173 (add `?mute` for no sound, or `?gfx=low|medium|high|ultra` to pin the graphics). Any static file server works too, but ES modules won't load from `file://`.

## Code map

Everything is plain JavaScript in `src/`. Edit a file, refresh the browser.

| File | What it does |
|---|---|
| `main.js` | game loop, states and glue |
| `world.js`, `city.js` | the street plan (`COAST`, `AVENUES` and `DISTRICTS` in `world.js`, with map-pixel coordinates; `ANCHORS` are the places missions use), oriented collision boxes, Havana's buildings, roads and shore |
| `car.js` | driving physics and the car list (`MODELS`); `carkit.js`, `taxi.js`, `classics.js`, `muscle.js`, `police.js` are the car models |
| `humans.js` | the animated people: one body on a 21-bone skeleton, posed in code |
| `player.js`, `camera.js`, `input.js` | on-foot movement, camera (chase, aim, scope), mouse and keys |
| `combat.js`, `ballistics.js` | weapons, the wheel, shooting, headshots and glass |
| `ai.js`, `officers.js`, `suspicion.js`, `wanted.js`, `hideouts.js` | traffic, pedestrians, police, suspicion and stars (`HEAT_FOR` in `wanted.js` sets what earns each star), hideouts |
| `response.js` | helicopters, the army (trucks, jeeps, tanks, soldiers), explosions and burning wrecks |
| `places.js`, `havana.js` | the hospital and the gun shop (stock and prices in `STOCK`); the far shore of the harbour, La Punta, street names and what the map draws |
| `missions.js`, `hud.js`, `audio.js` | missions, the 1970s HUD and map, synthesised sound |
| `graphics.js`, `post.js` | quality presets, post-processing, shadow framing, FPS overlay |

Good starting points: `MODELS` in `car.js` (mass, torque, gearing, grip), `config.js` (handling constants), `MISSIONS` in `missions.js`, `PRESETS` in `graphics.js`, `WEAPONS` in `combat.js`.
