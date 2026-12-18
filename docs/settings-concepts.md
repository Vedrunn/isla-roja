# Settings screen: ten directions, and the one built

The old settings screen was a boxed dashboard (a brown card, tab strip, bordered value boxes, rounded switches): a
different application from the main menu. All ten directions below keep every setting, every tab, the key-binding
editor, the 15-second display confirmation, undo / restore and the keyboard and controller navigation. They differ in
layout, navigation, type, background, controls and motion. The yardstick is the main menu: the living key art, ivory
Oswald capitals that warm with a golden glow, a gold hairline drawn in under the choice, a small gold diamond, Playball
script for the title, Special Elite for prose, and nothing boxed.

| # | Direction | Layout and navigation | Type and palette | Background | Controls | Motion | Verdict |
|---|---|---|---|---|---|---|---|
| 1 | Cinematic Minimalism | One centred column; categories as a single line of words at the top | Oswald capitals, ivory on near-black, one gold accent | Scene darkened to 80% | Hairline sliders, word toggles | Slow fades only | Clean but 10 tabs on one line crowd; info text has no place |
| 2 | Vintage Havana | Menu card of a 1970 nightclub: two columns, ornamental rules | Playball heads, Oswald body, cream and brass, paper grain | Sepia paper card over the scene | Engraved ◄ ► selectors | Card flips | Charming, but a paper card is a box again: drifts from the main menu's floating type |
| 3 | Luxury AAA | Three wide columns, big margins, huge section numbers | Oswald light and bold, cream, champagne gold | Blur of the scene | Thin pills | Long eased slides | Premium but the blur costs a full-screen pass every frame on the live scene |
| 4 | Dark Cinematic Glass | Stacked translucent panes, layered depth | Oswald, cream, amber glass edges | Frosted panes over the scene | Glass sliders | Panes parallax | The brief warns against glassmorphism; reads as a modern dashboard |
| 5 | Military Intelligence | A classified dossier: typed pages, stamps, redaction bars | Special Elite throughout, red stamps | Manila folder | Typewritten tick boxes | Pages slide like files | Strong for the briefing screens, wrong for the sunset key art; prose type is slow to scan |
| 6 | Film Archive | Categories as reels on a film strip, sprocket holes, frame numbers | Oswald, amber, scratches | Moving film grain and gate weave | Frame-counter values | Projector flicker between tabs | Lovely accent; as a whole layout the strip eats space and the flicker tires the eye |
| 7 | Modern Rockstar-inspired | Huge category word across the screen, options on a side rail | Oswald heavy, high contrast | Full-bleed scene, hard gradients | Bold bars | Big kinetic type swaps | Impressive, but the giant type competes with the key art it should sit under |
| 8 | Havana Noir | Deep shadow left, light falls on the active row only, like a desk lamp | Oswald, amber highlights | Scene almost black, one warm light pool | Glowing knobs | Light follows the cursor | Best atmosphere, but too dark to read long lists comfortably |
| 9 | Interactive Cinematic Panels | Category cards that open into panels, layered navigation | Oswald, cream, gold | Scene with panel shadows | Cards and drawers | Cards expand | Fun, but deep layering slows a screen people use for ten seconds |
| 10 | Ultimate hybrid | Main menu's floating type, three zones on the scene: script title and category list left, options centre, notes right; no card, no boxes | Playball title (as "Isla Roja"), Oswald capitals in ivory with gold-a values, Special Elite notes | The living key art (or the paused city) under a directional veil, a slow warm light drift and fine film grain | Main-menu hairline sliders with the diamond knob, OFF / ON word switches with a sliding hairline, ‹ VALUE › selectors with position diamonds, keycaps without boxes | A gold diamond and hairline that glide between categories, staggered row entrances, values that slide in from the side they came from, the info notes crossfading; restrained, eased, no bounce | **Chosen** |

## Why 10

It is the only direction that is the main menu itself, continued: the same scene stays alive behind it, the same
button language (ivory capitals, golden glow, hairline drawn in, diamond marker) carries every control, and the title
script appears in the same Playball as the game's logo. It takes the readable three-zone structure from 3, the light
pool from 8 (the warm glow on the current row and the light drift), the film grain and projector flicker from 6 (used
once, on the title, as the main menu does) and the slide motion from 9, and leaves out what each of those costs: boxes,
blur, glass, and motion that runs all the time.

Sound is the main menu's own (src/title/audio.js `uiTone`): hover on every category, row and button, tick on every
value change, select on opening a tab, a list or a dialog, back on leaving. Through the title's soundscape when opened
from the main menu, through the game's UI bus when opened from the pause menu.
