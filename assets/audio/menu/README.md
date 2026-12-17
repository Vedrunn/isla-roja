# Main menu soundscape — audio assets

The main menu (`src/title/audio.js`) plays an evening on the hill over Havana in layers. **No recordings ship with the game yet**:
every layer is synthesized in the browser from noise and oscillators, the same way the game makes all its other sounds
(`src/audio.js`). The synthesized layers are stand-ins: they have the right
placement, timing and mix, but they do not sound like field recordings. Real recordings make the biggest difference to the wind,
the surf, the helicopter and the sirens.

## How to add a recording

1. Put the file in this folder (`assets/audio/menu/`).
2. List it in `manifest.json` under its layer, for example:

   ```json
   { "layers": { "wind": "wind_loop.ogg", "siren": ["siren_wail.ogg", "siren_yelp.ogg"] } }
   ```

3. Reload. A listed layer plays the file instead of its synthesis. The volume, the fades, the movement with the evening and the 3D placement
   stay the same. A file that fails to load falls back to the synthesis and logs a warning.

Only files listed in the manifest are requested, so a missing file never shows up as a broken request.

## The layers

| Layer (manifest key) | What it should be | Format | Plays as |
|---|---|---|---|
| `wind` | Coastal hilltop wind, steady with soft gusts, no birds or voices | Stereo, 60–120 s, **seamless loop** | Ambience. Volume follows the gusts on screen |
| `leaves` | Palm fronds and banana leaves rustling in a breeze, close | Stereo, 30–60 s, seamless loop | Ambience. Volume follows the gusts |
| `surf` | Distant surf on a sea wall, heard from about 1.5 km and 140 m up: low wash, no hiss | Stereo, 60–120 s, seamless loop | Ambience. Louder at night |
| `city` | Distant city at dusk, heard from a hill: a low traffic hum and murmur, no close voices | Stereo, 60–180 s, seamless loop | Ambience. Quieter as the night goes on |
| `night` | Tropical night insects (crickets, tree frogs), soft | Stereo, 30–90 s, seamless loop | Ambience. Fades in with the dark |
| `helicopter` | A light helicopter hovering, about 150 m away: blade slap and turbine, no fly-by | **Mono**, 10–30 s, seamless loop | Effects. Placed in 3D on the helicopter |
| `siren` (one or more) | A 1960s/70s police siren (wail or yelp), dry, close-miked | **Mono**, 5–15 s, seamless loop | Ambience. One per patrol car, placed in 3D on the car. Distance, Doppler, air absorption and echo are added live |
| `explosion` (one or more) | A large explosion, dry, as close as possible | Mono, 2–6 s, one-shot | Effects. Placed in 3D, delayed by the speed of sound, filtered by distance |
| `horn` (one or more) | A single old car horn honk (or two), dry | Mono, 0.5–1.5 s, one-shot | Ambience. Panned at random, every 9–25 s |
| `ui_hover` | The menu's hover sound: a very short, soft tick | Mono, < 0.15 s | Effects |
| `ui_select` | The menu's select sound: a low, warm thud | Mono, < 1 s | Effects |
| `ui_back` | Going back: a lighter thud | Mono, < 0.5 s | Effects |
| `ui_tick` | A setting changed: a tiny click | Mono, < 0.05 s | Effects |

Formats: `.ogg` (Opus or Vorbis) or `.mp3`. Use 48 kHz, with peaks normalised to about −3 dBFS. The mix sets the levels, so do not
pre-attenuate. Loops must start and end at the same point of the waveform (crossfade the seam in an editor), or they will click.
Only use recordings you are licensed to ship.

The players control the levels with **Settings → Audio → Menu ambience / Menu effects**, or with AMBIENCE and EFFECTS in the menu's own
settings panel. The game's master volume, the mute (K) and "mute in background" also apply.
