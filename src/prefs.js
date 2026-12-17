// The player's preferences: every setting the game has, its range and default, and the store that keeps them in localStorage.
//
//   SETTINGS   one entry per setting. type: 'toggle' | 'slider' | 'choice'. apply says when a change takes effect:
//              'live' at once, 'confirm' at once but reverted after 15 s unless kept (display mode, resolution), 'restart' after a reload.
//              A setting with `gfx` is one of the graphics quality options: its value is null while it follows the chosen preset
//              (gfx[preset] is then what is in use) and a value of its own once the player has picked one (the preset shows CUSTOM).
//              `needs` names a capability the menu checks before offering the setting (post-processing, fullscreen, a gamepad...).
//   store      loaded once at start-up (before the game objects are made, so they can read it), validated value by value: a missing,
//              broken or out-of-range value falls back to its default, a damaged file is set aside and replaced by the defaults.
//              Changes are written back a moment later (sliders are dragged), and at once when the page is hidden or closed.
//
// No game module is imported here (input.js only lists the actions), so anything can import the store without import cycles.
import { ACTIONS, ACTION, defaultBindings, conflicts, bindable, overlap, keyName } from './input.js';

const KEY = 'islaRoja.settings.v2';
const VERSION = 2;

const pct = (v) => `${Math.round(v)}%`;
const off0 = (f = pct) => (v) => (v <= 0 ? 'OFF' : f(v));
const ev = (v) => (v === 0 ? '0 EV' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2).replace(/0$/, '').replace(/\.0$/, '')} EV`);
const mult = (v) => `${v.toFixed(2)}×`;
const deg = (v) => `${Math.round(v)}°`;
const cm = (v) => (v === 0 ? 'STANDARD' : `${v > 0 ? '+' : '−'}${Math.abs(Math.round(v))} CM`);

export const TABS = [
  { id: 'display', label: 'DISPLAY' },
  { id: 'graphics', label: 'GRAPHICS' },
  { id: 'performance', label: 'PERFORMANCE' },
  { id: 'audio', label: 'AUDIO' },
  { id: 'controls', label: 'CONTROLS' },
  { id: 'bindings', label: 'KEY BINDINGS' },
  { id: 'gameplay', label: 'GAMEPLAY' },
  { id: 'camera', label: 'CAMERA' },
  { id: 'interface', label: 'INTERFACE' },
  { id: 'access', label: 'ACCESSIBILITY' },
];

/* eslint-disable max-len */
export const SETTINGS = [
  // ---------------------------------------------------------------- DISPLAY
  { id: 'displayMode', tab: 'display', group: 'SCREEN', label: 'Display mode', type: 'choice', def: 'windowed', apply: 'confirm', needs: 'fullscreen',
    options: [['windowed', 'WINDOWED'], ['fullscreen', 'FULLSCREEN']],
    desc: 'Fullscreen fills the whole monitor with no browser bars (borderless). A browser cannot take exclusive fullscreen, so this is the fastest mode there is.' },
  { id: 'monitor', tab: 'display', group: 'SCREEN', label: 'Monitor', type: 'choice', def: 'current', apply: 'confirm', needs: 'monitors', dynamic: 'monitors',
    options: [['current', 'THIS MONITOR']],
    desc: 'Which monitor fullscreen opens on. The browser asks once for permission to see your other screens.' },
  { id: 'renderScale', tab: 'display', group: 'SCREEN', label: 'Render resolution', type: 'choice', def: 100, apply: 'confirm', dynamic: 'resolution',
    options: [[50, '50%'], [58, '58%'], [67, '67%'], [75, '75%'], [83, '83%'], [100, '100%'], [125, '125%'], [150, '150%'], [200, '200%']],
    desc: 'How many pixels the 3D picture is drawn with, as a share of the window. Under 100% is faster and softer (pair it with Sharpening), over 100% is supersampling: sharper and much slower. The interface always stays sharp.' },
  { id: 'dynRes', tab: 'display', group: 'SCREEN', label: 'Dynamic resolution', type: 'toggle', def: true,
    desc: 'Draws the picture with fewer pixels for a moment whenever the frame rate drops under the target below, and gives them back when there is time to spare. Effects and distances stay as they are.' },
  { id: 'dynTarget', tab: 'display', group: 'SCREEN', label: 'Dynamic resolution target', type: 'choice', def: 60, options: [[30, '30 FPS'], [45, '45 FPS'], [60, '60 FPS']],
    desc: 'The frame rate dynamic resolution tries to hold.', adv: true },
  { id: 'fpsLimit', tab: 'display', group: 'FRAME RATE', label: 'Frame rate limit', type: 'choice', def: 0,
    options: [[0, 'DISPLAY RATE'], [30, '30 FPS'], [40, '40 FPS'], [45, '45 FPS'], [60, '60 FPS'], [75, '75 FPS'], [90, '90 FPS'], [120, '120 FPS'], [144, '144 FPS']],
    desc: 'Caps the frame rate below your monitor\'s refresh rate: steadier frame pacing, less heat and fan noise on laptops. The browser always syncs to the display (V-Sync cannot be turned off and the refresh rate is the system\'s).' },
  { id: 'brightness', tab: 'display', group: 'PICTURE', label: 'Brightness', type: 'slider', def: 0, min: -1.5, max: 1.5, step: 0.25, fmt: ev,
    desc: 'Exposure, in photographic stops, on top of the time of day\'s own. Raise it if night scenes are too dark on your screen.' },
  { id: 'gamma', tab: 'display', group: 'PICTURE', label: 'Gamma', type: 'slider', def: 1, min: 0.7, max: 1.5, step: 0.05, fmt: (v) => v.toFixed(2), needs: 'post',
    desc: 'Lifts or deepens the mid-tones and shadows without touching pure black and white. Above 1.00 shows more detail in the dark.' },
  { id: 'contrast', tab: 'display', group: 'PICTURE', label: 'Contrast', type: 'slider', def: 1, min: 0.75, max: 1.3, step: 0.05, fmt: (v) => pct(v * 100),
    desc: 'The difference between light and dark parts of the picture.' },
  { id: 'saturation', tab: 'display', group: 'PICTURE', label: 'Colour saturation', type: 'slider', def: 1, min: 0, max: 1.5, step: 0.05, fmt: (v) => pct(v * 100),
    desc: 'How strong the colours are. 0% is black and white.' },

  // ---------------------------------------------------------------- GRAPHICS
  { id: 'gfxPreset', tab: 'graphics', group: 'QUALITY', label: 'Graphics quality', type: 'choice', def: 'auto', special: 'preset',
    options: [['auto', 'AUTO'], ['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH'], ['ultra', 'ULTRA']],
    desc: 'Sets every option below at once. AUTO starts at Medium and steps down by itself if the game runs slowly. Changing any single option makes the preset CUSTOM.',
    tip: 'LOW: integrated graphics and older laptops · MEDIUM: entry gaming GPUs · HIGH: mid-range GPUs · ULTRA: high-end GPUs.' },
  { id: 'shadowQ', tab: 'graphics', group: 'QUALITY', label: 'Shadows', type: 'choice', gfx: { low: 'off', medium: 'medium', high: 'high', ultra: 'ultra' },
    options: [['off', 'OFF'], ['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH'], ['ultra', 'ULTRA']],
    desc: 'Sun and moon shadows. Low is one shadow map round the player; Medium and up are cascades (3–4 maps, sharp near you and reaching far down the street).', tip: 'Ultra: 4 × 3072 px cascades to 320 m. One of the most demanding options.', cost: 3 },
  { id: 'shadowDist', tab: 'graphics', group: 'QUALITY', label: 'Shadow distance', type: 'choice', gfx: { low: 'full', medium: 'full', high: 'full', ultra: 'full' }, needs: 'csm',
    options: [['full', 'FULL'], ['mid', '75%'], ['near', '50%']],
    desc: 'How far from the camera the cascaded shadows reach, as a share of the shadow level\'s own range. Shorter is sharper near you and cheaper (fewer pixels of shadow map to draw into); the shadows beyond it simply fade out into the haze. Only the cascades (Shadows Medium and up) have a range to shorten.',
    tip: 'Medium: 170 m · High: 260 m · Ultra: 320 m at FULL. 75% and 50% scale those.', cost: 2 },
  { id: 'shadowRate', tab: 'graphics', group: 'QUALITY', label: 'Distant shadow updates', type: 'choice', gfx: { low: 'normal', medium: 'normal', high: 'normal', ultra: 'normal' }, needs: 'csm',
    options: [['normal', 'NORMAL'], ['reduced', 'REDUCED'], ['minimal', 'MINIMAL']],
    desc: 'How often the two far shadow cascades are drawn again. The near ones, where cars and people move, are always drawn every frame; a far map that is not due keeps its last picture (and is redrawn at once if the camera turns away from what it covers).',
    tip: 'Normal: every 2nd and 3rd frame · Reduced: every 3rd and 4th · Minimal: every 4th and 6th.', cost: 2 },
  { id: 'aoQ', tab: 'graphics', group: 'QUALITY', label: 'Ambient occlusion', type: 'choice', gfx: { low: 'off', medium: 'half', high: 'half', ultra: 'full' }, needs: 'post',
    options: [['off', 'OFF'], ['half', 'HALF RES'], ['full', 'FULL RES']],
    desc: 'Soft contact shadows in corners, under cars and between buildings (GTAO).' },
  { id: 'ssrQ', tab: 'graphics', group: 'QUALITY', label: 'Screen-space reflections', type: 'choice', gfx: { low: 'off', medium: 'on', high: 'on', ultra: 'on' }, needs: 'post',
    options: [['off', 'OFF'], ['on', 'ON']],
    desc: 'The sea, the harbour and the wet streets mirror the city: facades, cars, lit windows and lamps.' },
  { id: 'aaQ', tab: 'graphics', group: 'QUALITY', label: 'Anti-aliasing', type: 'choice', gfx: { low: 'smaa', medium: 'smaa', high: 'smaa', ultra: 'msaa4' }, needs: 'post', dynamic: 'msaa',
    options: [['off', 'OFF'], ['smaa', 'SMAA'], ['msaa2', 'MSAA 2× + SMAA'], ['msaa4', 'MSAA 4× + SMAA'], ['msaa8', 'MSAA 8× + SMAA']],
    desc: 'Smooths jagged edges. SMAA is a cheap filter on the finished picture; MSAA samples the geometry several times per pixel and is much heavier.' },
  { id: 'anisoQ', tab: 'graphics', group: 'QUALITY', label: 'Anisotropic filtering', type: 'choice', gfx: { low: 'native', medium: 'native', high: 'native', ultra: 'native' }, dynamic: 'aniso',
    options: [['1', 'OFF'], ['2', '2×'], ['4', '4×'], ['8', '8×'], ['native', 'AS AUTHORED (UP TO 16×)']],
    desc: 'Keeps textures sharp on surfaces seen at a slant: the road ahead, pavements, walls along a street. Caps the filtering of every texture.' },
  { id: 'viewDist', tab: 'graphics', group: 'QUALITY', label: 'Render distance', type: 'choice', gfx: { low: 'near', medium: 'medium', high: 'far', ultra: 'vfar' },
    options: [['near', '250 M'], ['medium', '400 M'], ['far', '600 M'], ['vfar', '900 M'], ['extreme', '1.4 KM'], ['island', 'WHOLE ISLAND']],
    desc: 'How far round you the world is drawn. Beyond it is plain haze, and the world loads into that circle as you move, so a smaller distance is a lot faster.', tip: '250 m · 400 m · 600 m · 900 m · 1.4 km · the whole island. The terrain, roads, buildings, trees and lamps all follow it.' },
  { id: 'grassQ', tab: 'graphics', group: 'QUALITY', label: 'Vegetation density', type: 'choice', gfx: { low: 'low', medium: 'medium', high: 'high', ultra: 'ultra' },
    options: [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH'], ['ultra', 'ULTRA'], ['max', 'MAXIMUM']],
    desc: 'How far round the camera the lawns and verges are covered with grass blades.', tip: 'Grass drawn to 12 / 20 / 26 / 32 / 40 m.' },
  { id: 'surfaceQ', tab: 'graphics', group: 'QUALITY', label: 'Surface detail', type: 'choice', gfx: { low: 'low', medium: 'medium', high: 'high', ultra: 'ultra' },
    options: [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH'], ['ultra', 'ULTRA']],
    desc: 'Relief on stone and brick (parallax mapping) and how far carved stonework and shutters keep their detail.' },
  { id: 'bloomQ', tab: 'graphics', group: 'QUALITY', label: 'Bloom quality', type: 'choice', gfx: { low: 'off', medium: 'low', high: 'high', ultra: 'high' }, needs: 'post',
    options: [['off', 'OFF'], ['low', 'LOW'], ['high', 'HIGH']],
    desc: 'The glow round lamps, neon and bright glints. Low works at a quarter of the screen\'s pixels, High at the full count.' },
  { id: 'trafficQ', tab: 'graphics', group: 'WORLD', label: 'Traffic density', type: 'choice', gfx: { low: 'low', medium: 'medium', high: 'high', ultra: 'ultra' },
    options: [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH'], ['ultra', 'ULTRA'], ['max', 'MAXIMUM']],
    desc: 'How many cars drive the streets round you. Each one is driven, simulated and drawn, so this weighs on the processor too.', tip: '14 / 24 / 32 / 40 / 50 cars.' },
  { id: 'crowdQ', tab: 'graphics', group: 'WORLD', label: 'Crowd density', type: 'choice', def: 'medium', apply: 'restart',
    options: [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH']],
    desc: 'How many people walk the pavements of Havana.', tip: '40 / 70 / 100 pedestrians. The crowd is built when the game loads, so this needs a restart.' },
  { id: 'treeLodQ', tab: 'graphics', group: 'WORLD', label: 'Tree detail distance', type: 'choice', gfx: { low: 'normal', medium: 'normal', high: 'normal', ultra: 'normal' },
    options: [['close', 'CLOSE'], ['normal', 'NORMAL'], ['far', 'FAR']],
    desc: 'How far from you a tree keeps its full trunk and limbs. Beyond it the same tree is drawn with a lighter trunk (fewer sides and rings: the same shape, from the same seed), in the picture and in the shadows. Leaves and crowns are the same at any distance.',
    tip: 'Close 45 m · Normal 75 m · Far 110 m. A small saving (only trunks and limbs change); measured at about 1% of the triangles in a wooded street.', cost: 1 },
  { id: 'particleQ', tab: 'graphics', group: 'EFFECTS', label: 'Particle density', type: 'choice', gfx: { low: 'full', medium: 'full', high: 'full', ultra: 'full' },
    options: [['full', 'FULL'], ['medium', 'MEDIUM'], ['low', 'LOW']],
    desc: 'How much smoke, sparks, blood spray and falling leaves the game makes. The stains and skid marks they leave behind are the same.', tip: 'Medium makes about two thirds of them, Low about a third.', cost: 1 },

  { id: 'motionBlur', tab: 'graphics', group: 'EFFECTS', label: 'Motion blur', type: 'slider', def: 0, min: 0, max: 100, step: 5, fmt: off0(), needs: 'post', also: ['camera', 'access'],
    desc: 'Blurs the picture along the camera\'s movement when you turn fast or drive at speed. Things right in front of the camera (your car, Calvin) stay sharp.' },
  { id: 'dof', tab: 'graphics', group: 'EFFECTS', label: 'Depth of field', type: 'toggle', def: true, needs: 'post', also: ['camera'],
    desc: 'The cinematic camera behind the menus focuses on the streets it circles and lets the rest go soft.' },
  { id: 'bloomInt', tab: 'graphics', group: 'EFFECTS', label: 'Bloom intensity', type: 'slider', def: 100, min: 0, max: 200, step: 10, fmt: pct, needs: 'post',
    desc: 'How strongly lamps and neon glow (when Bloom quality is not Off).' },
  { id: 'chromatic', tab: 'graphics', group: 'EFFECTS', label: 'Chromatic aberration', type: 'slider', def: 0, min: 0, max: 100, step: 5, fmt: off0(), needs: 'post',
    desc: 'The colour fringes of an old lens, towards the edges of the picture.' },
  { id: 'grain', tab: 'graphics', group: 'EFFECTS', label: 'Film grain', type: 'slider', def: 100, min: 0, max: 200, step: 10, fmt: off0(), needs: 'post',
    desc: 'The grain of 1970s film stock, strongest in the mid-tones.' },
  { id: 'vignette', tab: 'graphics', group: 'EFFECTS', label: 'Vignette', type: 'slider', def: 100, min: 0, max: 200, step: 10, fmt: off0(), needs: 'post',
    desc: 'The warm darkening towards the corners of a faded print.' },
  { id: 'sharpen', tab: 'graphics', group: 'EFFECTS', label: 'Sharpening', type: 'slider', def: 0, min: 0, max: 100, step: 5, fmt: off0(), needs: 'post', also: ['display'],
    desc: 'Contrast-adaptive sharpening on the finished picture. Brings back crispness lost to anti-aliasing or a render resolution under 100%.' },
  { id: 'grade', tab: 'graphics', group: 'EFFECTS', label: 'Colour grade', type: 'slider', def: 100, min: 0, max: 100, step: 5, fmt: off0(), needs: 'post',
    desc: 'The warm "Havana 1970" look: amber highlights, teal shadows, olive greens and the lifted blacks of a faded print. 0% shows the neutral picture.' },
  // ---------------------------------------------------------------- PERFORMANCE (the tab also shows the options above and in DISPLAY that decide speed: PERF_GROUPS)
  { id: 'perfMode', tab: 'performance', group: 'PRESET', label: 'Performance preset', type: 'choice', derived: true, special: 'perfmode',
    options: [['ultra', 'ULTRA PERFORMANCE'], ['balanced', 'BALANCED PERFORMANCE'], ['quality', 'QUALITY PERFORMANCE'], ['custom', 'CUSTOM']],
    desc: 'Sets the graphics level and every performance option below at once. The preset shown is worked out from the options, so changing any one of them makes it CUSTOM and keeps your choices.',
    tip: 'UNDO CHANGES at the bottom brings back everything as it was when you opened this screen.' },
  { id: 'adaptive', tab: 'performance', group: 'AUTOMATIC OPTIMISATION', label: 'Adaptive quality', type: 'toggle', def: false,
    desc: 'Keeps the frame rate at the target by lowering the options that cost most and show least (one at a time, after dynamic resolution has already done what it can), and gives them back when there is time to spare. It waits between changes and never goes below your own choices; switching it off puts your settings straight back.',
    tip: 'First: ambient occlusion to half resolution, bloom to low, particles, distant shadow updates, reflections… Last: shadows, view distance, traffic.' },
  { id: 'perfAnalyse', tab: 'performance', group: 'AUTOMATIC OPTIMISATION', label: 'Analyse this PC', type: 'action', button: 'ANALYSE & APPLY',
    desc: 'Reads what the browser reveals about your graphics card, memory and processor (and how the game has run so far), picks the preset that suits, and applies it. Your settings can be brought back with UNDO CHANGES.',
    tip: 'The browser hides or rounds some of this (memory is reported as at most 8 GB), so the result is an estimate: the monitor above shows how it really runs.' },
  { id: 'bgThrottle', tab: 'performance', group: 'CPU & MEMORY', label: 'Save power in the background', type: 'toggle', def: false,
    desc: 'While the game window is open but not the one you are using (another window in front, or on a second monitor), it is drawn at 20 frames a second instead of flat out: less processor and graphics work, less heat, and whatever you are doing in front stays smooth.', cost: 0 },
  { id: 'gfxNote', tab: 'graphics', group: 'NOT AVAILABLE IN THE BROWSER', type: 'note',
    label: 'Ray tracing, screen-space global illumination, DLSS / FSR 2 / XeSS upscaling, HDR output, exclusive fullscreen, V-Sync off and refresh-rate choice need native graphics APIs a browser does not give a page (WebGL 2), so they are not offered. Render resolution with Sharpening is the upscaling the game has.' },

  // ---------------------------------------------------------------- AUDIO
  { id: 'volMaster', tab: 'audio', group: 'VOLUME', label: 'Master volume', type: 'slider', def: 100, min: 0, max: 100, step: 5, fmt: off0(), desc: 'Everything the game plays, voices included. K mutes it all in the game.' },
  { id: 'volVehicles', tab: 'audio', group: 'VOLUME', label: 'Vehicles', type: 'slider', def: 100, min: 0, max: 100, step: 5, fmt: off0(), desc: 'Engines, tyres skidding, crashes, flat tyres, car doors, the helicopter\'s rotor.' },
  { id: 'volWeapons', tab: 'audio', group: 'VOLUME', label: 'Weapons & combat', type: 'slider', def: 100, min: 0, max: 100, step: 5, fmt: off0(), desc: 'Gunshots and their echo down the street, reloads, casings, punches, bodies falling.' },
  { id: 'volAmbience', tab: 'audio', group: 'VOLUME', label: 'City & sirens', type: 'slider', def: 100, min: 0, max: 100, step: 5, fmt: off0(), desc: 'The murmur of the city, humming and flickering street lamps, police sirens.' },
  { id: 'volDialogue', tab: 'audio', group: 'VOLUME', label: 'Dialogue', type: 'slider', def: 75, min: 0, max: 100, step: 5, fmt: off0(), desc: 'Spoken lines, the radio squelch and morse. At OFF the lines are shown as subtitles only. V cycles it in the game.' },
  { id: 'volUI', tab: 'audio', group: 'VOLUME', label: 'Interface & alerts', type: 'slider', def: 100, min: 0, max: 100, step: 5, fmt: off0(), desc: 'Wanted-star chimes, hit markers, the heartbeat at low health, the shop till, the route chime.' },
  { id: 'menuAmb', tab: 'audio', group: 'MAIN MENU', label: 'Menu ambience', type: 'slider', def: 80, min: 0, max: 100, step: 5, fmt: off0(), desc: 'The evening behind the main menu: the sea breeze and the leaves, the surf far below, the hum of the city, the crickets after dark, the sirens crossing Havana.' },
  { id: 'menuFx', tab: 'audio', group: 'MAIN MENU', label: 'Menu effects', type: 'slider', def: 80, min: 0, max: 100, step: 5, fmt: off0(), desc: 'The helicopter over the hill, the blasts in the city, and the menu\'s own sounds.' },
  { id: 'dynRange', tab: 'audio', group: 'OUTPUT', label: 'Dynamic range', type: 'choice', def: 'wide',
    options: [['wide', 'WIDE (CINEMATIC)'], ['standard', 'STANDARD'], ['night', 'NIGHT MODE']],
    desc: 'Wide keeps the full punch of gunfire against quiet streets. Standard evens the loud and the quiet out for TV speakers. Night mode squeezes everything into a narrow band, for playing quietly.' },
  { id: 'audioOut', tab: 'audio', group: 'OUTPUT', label: 'Speaker layout', type: 'choice', def: 'stereo', options: [['stereo', 'STEREO / HEADPHONES'], ['mono', 'MONO']],
    desc: 'Mono folds both channels into one, for a single speaker or hearing in one ear.' },
  { id: 'audioDevice', tab: 'audio', group: 'OUTPUT', label: 'Output device', type: 'choice', def: 'default', needs: 'sink', dynamic: 'devices', options: [['default', 'SYSTEM DEFAULT']],
    desc: 'Where the game\'s sound goes. The device list needs the browser\'s permission to name your devices.' },
  { id: 'bgMute', tab: 'audio', group: 'OUTPUT', label: 'Mute in background', type: 'toggle', def: true, desc: 'Silences the game while its tab or window is not in front.' },
  { id: 'subtitles', tab: 'audio', group: 'VOICES & SUBTITLES', label: 'Subtitles', type: 'toggle', def: true, also: ['access', 'interface'], desc: 'Shows every spoken line at the bottom of the screen as it is typed out. J in the game.' },
  { id: 'subSize', tab: 'audio', group: 'VOICES & SUBTITLES', label: 'Subtitle size', type: 'choice', def: 100, also: ['access'], options: [[85, 'SMALL'], [100, 'MEDIUM'], [125, 'LARGE'], [150, 'EXTRA LARGE'], [180, 'HUGE']], desc: 'The size of the subtitle text.' },
  { id: 'subBg', tab: 'audio', group: 'VOICES & SUBTITLES', label: 'Subtitle background', type: 'slider', def: 97, min: 0, max: 100, step: 5, fmt: off0(), also: ['access'], desc: 'How solid the card behind the subtitles is. At 0% the text gets an outline instead.' },
  { id: 'subNames', tab: 'audio', group: 'VOICES & SUBTITLES', label: 'Speaker names', type: 'toggle', def: true, also: ['access'], desc: 'Shows who is speaking above each line, in their colour.' },

  // ---------------------------------------------------------------- CONTROLS
  { id: 'mouseSens', tab: 'controls', group: 'MOUSE', label: 'Mouse sensitivity', type: 'slider', def: 1, min: 0.1, max: 3, step: 0.05, fmt: mult, desc: 'How far the camera turns for a movement of the mouse.' },
  { id: 'mouseX', tab: 'controls', group: 'MOUSE', label: 'Horizontal sensitivity', type: 'slider', def: 100, min: 25, max: 200, step: 5, fmt: pct, desc: 'Left-right turning, on top of the sensitivity above.', adv: true },
  { id: 'mouseY', tab: 'controls', group: 'MOUSE', label: 'Vertical sensitivity', type: 'slider', def: 100, min: 25, max: 200, step: 5, fmt: pct, desc: 'Up-down turning, on top of the sensitivity above.', adv: true },
  { id: 'aimSens', tab: 'controls', group: 'MOUSE', label: 'Aiming sensitivity', type: 'slider', def: 100, min: 25, max: 200, step: 5, fmt: pct, desc: 'Turning speed while aiming down the sights or through a scope, for mouse and stick. Lower is steadier.' },
  { id: 'invertX', tab: 'controls', group: 'MOUSE', label: 'Invert horizontal', type: 'toggle', def: false, desc: 'Moving the mouse right turns the camera left.' },
  { id: 'invertY', tab: 'controls', group: 'MOUSE', label: 'Invert vertical', type: 'toggle', def: false, desc: 'Moving the mouse forward looks down, like a flight stick.' },
  { id: 'mouseSmooth', tab: 'controls', group: 'MOUSE', label: 'Mouse smoothing', type: 'slider', def: 0, min: 0, max: 100, step: 5, fmt: off0(), desc: 'Averages the mouse over a few frames: smoother camera, a little lag.', adv: true },
  { id: 'rawInput', tab: 'controls', group: 'MOUSE', label: 'Raw mouse input', type: 'toggle', def: true, needs: 'raw',
    desc: 'Reads the mouse without the operating system\'s pointer acceleration, so the same movement always turns the camera by the same amount. Takes effect the next time the mouse is captured.' },
  { id: 'padOn', tab: 'controls', group: 'CONTROLLER', label: 'Controller', type: 'toggle', def: true, desc: 'Lets a connected gamepad (Xbox, PlayStation or any standard controller) play the game and use the menus.' },
  { id: 'padSens', tab: 'controls', group: 'CONTROLLER', label: 'Look sensitivity', type: 'slider', def: 1, min: 0.2, max: 3, step: 0.05, fmt: mult, desc: 'How fast the right stick turns the camera.' },
  { id: 'padInvertY', tab: 'controls', group: 'CONTROLLER', label: 'Invert look up / down', type: 'toggle', def: false, desc: 'Pushing the right stick up looks down.' },
  { id: 'padDead', tab: 'controls', group: 'CONTROLLER', label: 'Stick deadzone', type: 'slider', def: 15, min: 3, max: 40, step: 1, fmt: pct, desc: 'How far a stick must move before it counts. Raise it if the camera or Calvin drift on their own.' },
  { id: 'rumble', tab: 'controls', group: 'CONTROLLER', label: 'Vibration', type: 'slider', def: 70, min: 0, max: 100, step: 5, fmt: off0(), desc: 'Rumble on gunshots, hits, crashes and explosions.' },
  { id: 'sprintMode', tab: 'controls', group: 'HOLD OR TOGGLE', label: 'Run', type: 'choice', def: 'hold', also: ['access'], options: [['hold', 'HOLD'], ['toggle', 'TOGGLE']], desc: 'Hold the run key, or press it once to run until you stop.' },
  { id: 'aimMode', tab: 'controls', group: 'HOLD OR TOGGLE', label: 'Aim', type: 'choice', def: 'hold', also: ['access'], options: [['hold', 'HOLD'], ['toggle', 'TOGGLE']], desc: 'Hold the aim button, or press it once to aim and again to lower the gun.' },
  { id: 'crouchMode', tab: 'controls', group: 'HOLD OR TOGGLE', label: 'Crouch', type: 'choice', def: 'toggle', also: ['access'], options: [['toggle', 'TOGGLE'], ['hold', 'HOLD']], desc: 'Press once to crouch and again to stand, or crouch only while the key is held.' },
  { id: 'wheelMode', tab: 'controls', group: 'HOLD OR TOGGLE', label: 'Weapon wheel', type: 'choice', def: 'hold', also: ['access'], options: [['hold', 'HOLD (TAP TO KEEP OPEN)'], ['toggle', 'TOGGLE']], desc: 'Hold to pick a weapon and let go to take it, or press once to open and again (or click) to pick.' },

  // ---------------------------------------------------------------- GAMEPLAY
  { id: 'difficulty', tab: 'gameplay', group: 'CHALLENGE', label: 'Difficulty', type: 'choice', def: 'normal', options: [['easy', 'EASY'], ['normal', 'NORMAL'], ['hard', 'HARD']],
    desc: 'How much damage Calvin takes and how quickly people grow suspicious of him.', tip: 'Easy: 60% damage, 75% suspicion · Normal: 100% · Hard: 140% damage, 125% suspicion.' },
  { id: 'transmission', tab: 'gameplay', group: 'DRIVING', label: 'Gearbox', type: 'choice', def: 'car', also: ['access'], options: [['car', 'EACH CAR\'S OWN'], ['auto', 'ALWAYS AUTOMATIC'], ['manual', 'ALWAYS MANUAL']],
    desc: 'Every car comes with its own gearbox; half of them are manual (E / Q to shift). Always automatic takes the clutch work away.' },
  { id: 'units', tab: 'gameplay', group: 'DRIVING', label: 'Units', type: 'choice', def: 'metric', also: ['interface'], options: [['metric', 'KM/H · METRES'], ['imperial', 'MPH · FEET']], desc: 'Speedometer, route distances and the map scale.' },
  { id: 'wheelSlow', tab: 'gameplay', group: 'COMBAT', label: 'Weapon wheel slows time', type: 'toggle', def: true, desc: 'The world slows to a crawl while the weapon wheel is open.' },
  { id: 'deathSlow', tab: 'gameplay', group: 'COMBAT', label: 'Slow motion when wasted', type: 'toggle', def: true, desc: 'Calvin\'s last seconds play out in slow motion.' },

  // ---------------------------------------------------------------- CAMERA
  { id: 'fovFoot', tab: 'camera', group: 'FIELD OF VIEW', label: 'On-foot field of view', type: 'slider', def: 60, min: 45, max: 90, step: 1, fmt: deg, also: ['display'], desc: 'How wide the camera sees on foot (vertical angle). Aiming zooms in from it.' },
  { id: 'fovCar', tab: 'camera', group: 'FIELD OF VIEW', label: 'Vehicle field of view', type: 'slider', def: 60, min: 45, max: 90, step: 1, fmt: deg, also: ['display'], desc: 'How wide the chase camera sees behind a car, before the speed widens it.' },
  { id: 'eyeCar', tab: 'camera', group: 'FIELD OF VIEW', label: 'First-person seat height', type: 'slider', def: 0, min: -15, max: 25, step: 1, fmt: cm, desc: 'How high the driver\'s eyes are in first person in a car, from the standard height: higher to see more over the dashboard and out through the windscreen, lower to sit down in the seat.' },
  { id: 'speedFov', tab: 'camera', group: 'FIELD OF VIEW', label: 'Speed effect', type: 'slider', def: 100, min: 0, max: 150, step: 10, fmt: off0(), desc: 'The chase camera widens as the car gathers speed.' },
  { id: 'camDistFoot', tab: 'camera', group: 'CAMERA', label: 'On-foot camera distance', type: 'slider', def: 100, min: 75, max: 150, step: 5, fmt: pct, desc: 'How far behind Calvin\'s shoulder the camera sits. The camera still comes in close in tight alleys.' },
  { id: 'camDistCar', tab: 'camera', group: 'CAMERA', label: 'Vehicle camera distance', type: 'slider', def: 100, min: 75, max: 150, step: 5, fmt: pct, desc: 'How far behind the car the chase camera sits.' },
  { id: 'camFar', tab: 'camera', group: 'CAMERA', label: 'Camera position', type: 'choice', def: false, options: [[false, 'CLOSE'], [true, 'FAR'], ['first', 'FIRST PERSON']], desc: 'The close or the far camera, or the view from Calvin\'s own eyes (or the driver\'s seat in a car). C in the game goes through them.' },
  { id: 'autoCenter', tab: 'camera', group: 'CAMERA', label: 'Vehicle camera auto-centre', type: 'choice', def: 'normal', options: [['off', 'OFF'], ['slow', 'SLOW'], ['normal', 'NORMAL'], ['fast', 'FAST']],
    desc: 'How soon, and how quickly, the chase camera swings back behind the car after you look round with the mouse or stick. Off leaves it where you put it.' },
  { id: 'camShake', tab: 'camera', group: 'VISUAL EXPERIENCE', label: 'Camera shake', type: 'slider', def: 100, min: 0, max: 150, step: 10, fmt: off0(), also: ['access'], desc: 'The jolt of crashes, explosions, punches and a blown tyre.' },
  { id: 'screenFx', tab: 'camera', group: 'VISUAL EXPERIENCE', label: 'Damage screen effects', type: 'slider', def: 100, min: 0, max: 100, step: 10, fmt: off0(), also: ['access', 'interface'], desc: 'Blood on the lens, the red flash when hit and the red pulse at the edges at low health.' },

  // ---------------------------------------------------------------- INTERFACE
  { id: 'menuCycle', tab: 'interface', group: 'MAIN MENU', label: 'Main menu day & night', type: 'choice', def: 8, options: [[4, '4 MIN'], [8, '8 MIN'], [12, '12 MIN'], [20, '20 MIN']],
    desc: 'How long the evening behind the main menu takes to go from the sunset into the night and back to the sunset again.' },
  { id: 'hudShow', tab: 'interface', group: 'HUD', label: 'Show HUD', type: 'toggle', def: true, desc: 'The whole heads-up display. Turn it off for screenshots or a cinematic run.' },
  { id: 'hudScale', tab: 'interface', group: 'HUD', label: 'HUD size', type: 'slider', def: 100, min: 70, max: 150, step: 5, fmt: pct, also: ['access'], desc: 'The clock, the minimap, the panels and the speedometer, on top of the screen\'s own size.' },
  { id: 'hudOpacity', tab: 'interface', group: 'HUD', label: 'HUD opacity', type: 'slider', def: 100, min: 30, max: 100, step: 5, fmt: pct, desc: 'How see-through the HUD is.' },
  { id: 'hudSusp', tab: 'interface', group: 'HUD', label: 'Suspicion meter', type: 'toggle', def: true, desc: 'The eye at the top of the screen and how suspicious people are.' },
  { id: 'hudObj', tab: 'interface', group: 'HUD', label: 'Mission objectives', type: 'toggle', def: true, desc: 'The operation card with the current objective and its timer.' },
  { id: 'hudPrompts', tab: 'interface', group: 'HUD', label: 'Interaction prompts', type: 'toggle', def: true, desc: '"F  GET IN" and the other button prompts.' },
  { id: 'hudToasts', tab: 'interface', group: 'HUD', label: 'Notifications', type: 'toggle', def: true, desc: 'The short messages on the side: wanted stars, crashes, money, graphics changes. Important warnings are always shown.' },
  { id: 'hudSpeedo', tab: 'interface', group: 'HUD', label: 'Speedometer', type: 'toggle', def: true, desc: 'The dial with the speed, revs and gear while driving.' },
  { id: 'lookHint', tab: 'interface', group: 'HUD', label: 'Tutorial hints', type: 'toggle', def: true, desc: 'Reminders such as "CLICK TO LOOK AROUND" while the mouse is not captured.' },
  { id: 'miniShow', tab: 'interface', group: 'MINIMAP', label: 'Minimap', type: 'toggle', def: true, desc: 'The round map with the health ring at the bottom left.' },
  { id: 'miniRotate', tab: 'interface', group: 'MINIMAP', label: 'Minimap orientation', type: 'choice', def: 'rotate', options: [['rotate', 'TURNS WITH CAMERA'], ['north', 'NORTH UP']], desc: 'Turn the map with the camera (what is ahead is up), or keep north up.' },
  { id: 'miniZoom', tab: 'interface', group: 'MINIMAP', label: 'Minimap zoom', type: 'slider', def: 100, min: 60, max: 180, step: 10, fmt: pct, desc: 'How much of the city the minimap shows. Higher is closer.' },
  { id: 'gps', tab: 'interface', group: 'MINIMAP', label: 'GPS route', type: 'toggle', def: true, desc: 'The route to your map marks or the mission objective, drawn on the minimap, with the distance beside it.' },
  { id: 'xhair', tab: 'interface', group: 'CROSSHAIR', label: 'Crosshair', type: 'choice', def: 'circle', options: [['circle', 'CIRCLE'], ['dot', 'DOT'], ['cross', 'CROSS'], ['off', 'OFF']], desc: 'The aiming reticle shown while a gun is drawn.' },
  { id: 'xhairSize', tab: 'interface', group: 'CROSSHAIR', label: 'Crosshair size', type: 'slider', def: 100, min: 50, max: 200, step: 10, fmt: pct, desc: 'How big the reticle is.' },
  { id: 'xhairColor', tab: 'interface', group: 'CROSSHAIR', label: 'Crosshair colour', type: 'choice', def: 'cream', options: [['cream', 'CREAM'], ['white', 'WHITE'], ['green', 'GREEN'], ['yellow', 'YELLOW'], ['cyan', 'CYAN'], ['magenta', 'MAGENTA']], desc: 'Pick a colour that stands out against the streets for your eyes.' },
  { id: 'hitmarker', tab: 'interface', group: 'CROSSHAIR', label: 'Hit markers', type: 'toggle', def: true, desc: 'The reticle flashes red (and swells for a headshot) when a shot lands.' },
  { id: 'perf', tab: 'interface', group: 'PERFORMANCE', label: 'Performance overlay', type: 'choice', def: 'off', also: ['display'], options: [['off', 'OFF'], ['fps', 'FPS'], ['detailed', 'DETAILED']], desc: 'Frame rate, or frame rate with frame time, draw calls, triangles, resolution and active effects. F3 in the game.' },

  // ---------------------------------------------------------------- ACCESSIBILITY
  { id: 'uiScale', tab: 'access', group: 'VISION', label: 'Menu & text size', type: 'slider', def: 100, min: 80, max: 150, step: 5, fmt: pct, desc: 'The size of the menus, subtitles, prompts and notifications.' },
  { id: 'highContrast', tab: 'access', group: 'VISION', label: 'High-contrast interface', type: 'toggle', def: false, desc: 'Solid dark backgrounds and bright text for the HUD, prompts, notifications and menus.' },
  { id: 'colorblind', tab: 'access', group: 'VISION', label: 'Colour-blind mode', type: 'choice', def: 'off', needs: 'post',
    options: [['off', 'OFF'], ['protan', 'PROTANOPIA (RED)'], ['deutan', 'DEUTERANOPIA (GREEN)'], ['tritan', 'TRITANOPIA (BLUE)']],
    desc: 'Shifts the colours you confuse into ones you tell apart (daltonisation), over the whole picture: police lights, blood, the map\'s marks.' },
  { id: 'cbStrength', tab: 'access', group: 'VISION', label: 'Colour-blind strength', type: 'slider', def: 100, min: 10, max: 100, step: 10, fmt: pct, needs: 'post', desc: 'How strongly the colours are shifted.' },
  { id: 'reduceFlash', tab: 'access', group: 'MOTION & FLASHING', label: 'Reduce flashing', type: 'toggle', def: false,
    desc: 'The low-health edges glow steadily instead of pulsing with the heartbeat, no red flash on being hit, no blinking interface elements.' },
  { id: 'soundCues', tab: 'access', group: 'AUDIO CUES', label: 'Visual sound cues', type: 'toggle', def: false,
    desc: 'Shows where gunfire, explosions and police sirens are coming from with markers round the centre of the screen.' },
];
/* eslint-enable max-len */
export const DEF = Object.fromEntries(SETTINGS.map((s) => [s.id, s]));

// How much an option can cost at its most demanding value, 1 (little) to 3 (a lot): a design estimate that the performance tab shows as dots, not a measurement.
// (The options defined above with a `cost` of their own say so there.)
for (const [id, c] of Object.entries({ renderScale: 3, aoQ: 2, ssrQ: 2, aaQ: 2, anisoQ: 1, viewDist: 3, grassQ: 2, surfaceQ: 2, bloomQ: 1, trafficQ: 2, crowdQ: 1, motionBlur: 2, dof: 1, sharpen: 1 })) DEF[id].cost = c;

/** What the PERFORMANCE tab lists, in order: options of the other tabs that decide how fast the game runs, and the ones that only live there. */
export const PERF_GROUPS = [
  ['PRESET', ['perfMode']],
  ['AUTOMATIC OPTIMISATION', ['adaptive', 'perfAnalyse']],
  ['RESOLUTION & FRAME RATE', ['renderScale', 'dynRes', 'dynTarget', 'fpsLimit', 'sharpen', 'aaQ']],
  ['SHADOWS & LIGHTING', ['shadowQ', 'shadowDist', 'shadowRate', 'aoQ', 'ssrQ']],
  ['TEXTURES & MATERIALS', ['anisoQ', 'surfaceQ']],
  ['EFFECTS', ['bloomQ', 'motionBlur', 'dof', 'particleQ']],
  ['WORLD & DISTANCE', ['viewDist', 'grassQ', 'treeLodQ', 'trafficQ', 'crowdQ']],
  ['CPU & MEMORY', ['bgThrottle', 'perf']],
];
const PERF_IDS = new Set(PERF_GROUPS.flatMap(([, ids]) => ids));
/** The options of a tab as [group, [setting...]] lists, in the order the settings screen shows them. */
export function tabGroups(tab) {
  if (tab === 'performance') return PERF_GROUPS.map(([g, ids]) => [g, ids.map((id) => DEF[id])]);
  const out = [];
  for (const d of SETTINGS) {
    if (d.tab !== tab && !(d.also || []).includes(tab)) continue;
    if (!out.length || out.at(-1)[0] !== d.group) out.push([d.group, []]);
    out.at(-1)[1].push(d);
  }
  return out;
}

/** Built-in key layouts (the player's own changes are kept as CUSTOM). */
export const LAYOUTS = {
  wasd: { label: 'WASD (DEFAULT)', map: {} },
  esdf: { label: 'ESDF', map: { forward: ['KeyE', 'ArrowUp'], back: ['KeyD', 'ArrowDown'], left: ['KeyS', 'ArrowLeft'], right: ['KeyF', 'ArrowRight'],
    accelerate: ['KeyE', 'ArrowUp'], brake: ['KeyD', 'ArrowDown'], steerLeft: ['KeyS', 'ArrowLeft'], steerRight: ['KeyF', 'ArrowRight'],
    interact: ['KeyG'], shiftUp: ['KeyR'], shiftDown: ['KeyW'], reload: ['KeyT'], resetCar: ['KeyT'], camera: ['KeyV'], voice: ['KeyB'], map: ['KeyM'] } },
  arrows: { label: 'ARROWS + RIGHT HAND', map: { forward: ['ArrowUp', null], back: ['ArrowDown', null], left: ['ArrowLeft', null], right: ['ArrowRight', null],
    accelerate: ['ArrowUp', null], brake: ['ArrowDown', null], steerLeft: ['ArrowLeft', null], steerRight: ['ArrowRight', null],
    sprint: ['ShiftRight', null], jump: ['Numpad0', null], crouch: ['ControlRight', null], handbrake: ['Numpad0', null], wheelie: ['ControlRight', null],
    interact: ['Enter', null], reload: ['Numpad1', null], resetCar: ['Numpad1', null], shiftUp: ['Numpad5', null], shiftDown: ['Numpad2', null],
    wheel: ['Numpad3', null], map: ['Numpad8', null], camera: ['Numpad9', null] } },
};
export function layoutBindings(name) {
  const b = defaultBindings(), L = LAYOUTS[name]?.map || {};
  for (const [id, keys] of Object.entries(L)) b[id].keys = [keys[0] ?? null, keys[1] ?? null];
  return b;
}

// ---------------------------------------------------------------- validation
function validValue(d, v) {
  if (d.type === 'note' || d.type === 'action' || d.derived) return undefined; // (nothing to keep: a note, a button, a value worked out from others)
  if (d.gfx && v === null) return null;              // follows the preset
  if (v === undefined) return d.gfx ? null : d.def;
  switch (d.type) {
    case 'toggle': return typeof v === 'boolean' ? v : d.gfx ? null : d.def;
    case 'slider': {
      const n = Number(v); if (!Number.isFinite(n)) return d.def;
      const k = Math.round((Math.min(d.max, Math.max(d.min, n)) - d.min) / d.step);
      return +(d.min + k * d.step).toFixed(4);
    }
    case 'choice': {
      if (d.dynamic === 'monitors' || d.dynamic === 'devices') return typeof v === 'string' && v.length < 300 ? v : d.def; // filled in at run time
      return d.options.some(([o]) => o === v) ? v : d.gfx ? null : d.def;
    }
    default: return d.def;
  }
}
function validBindings(raw, problems) {
  const b = defaultBindings();
  if (!raw || typeof raw !== 'object') return b;
  for (const a of ACTIONS) {
    const r = raw[a.id]; if (!r || typeof r !== 'object') continue;
    const keys = Array.isArray(r.keys) ? r.keys.slice(0, 2).map((c, k) => (c === null || bindable(c) || (k === 0 && c === a.lock) ? c : undefined)) : [];
    if (keys.length === 2 && !keys.includes(undefined) && (keys[0] || keys[1] || a.lock)) b[a.id].keys = keys;
    else if (r.keys !== undefined) problems.push(`binding for ${a.label} was invalid`);
    if (r.pad === null || (typeof r.pad === 'string' && /^Pad\d{1,2}$/.test(r.pad))) b[a.id].pad = r.pad;
    if (a.lock) b[a.id].keys[0] = a.lock;
  }
  // conflicting pairs (a hand-edited file, an old version): the later action goes back to its default, and if that clashes too, all do
  let c = conflicts(b);
  if (c.length) {
    const d = defaultBindings();
    for (const { b: id } of c) b[id] = d[id];
    if (conflicts(b).length) { problems.push('key bindings clashed and were reset'); return d; }
    problems.push('clashing key bindings were reset');
  }
  return b;
}

// ---------------------------------------------------------------- the store
class Store {
  constructor() {
    this.v = {}; this.binds = defaultBindings(); this.subs = []; this.problems = []; this.hold = {}; this.timer = 0;
    this.load();
    const flush = () => { if (this.timer) { clearTimeout(this.timer); this.timer = 0; this.write(); } };
    addEventListener('pagehide', flush); addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  }

  load() {
    let raw = null, data = null;
    try { raw = localStorage.getItem(KEY); } catch { /* no storage at all: defaults, nothing is kept */ this.noStorage = true; }
    if (raw) {
      try { data = JSON.parse(raw); if (!data || typeof data !== 'object' || typeof data.values !== 'object') throw new Error('bad shape'); }
      catch { // a damaged file: keep a copy for the curious and start again from the defaults
        try { localStorage.setItem(`${KEY}.damaged`, raw); } catch { /* fine */ }
        this.problems.push('the settings file was damaged and has been replaced by the defaults'); data = null;
      }
    }
    const values = data?.values || (raw ? {} : this.legacy());
    for (const d of SETTINGS) { const v = validValue(d, values[d.id]); if (v !== undefined) this.v[d.id] = v; if (values[d.id] !== undefined && v !== values[d.id] && !(d.gfx && v === null)) this.problems.push(`${d.label}: ${JSON.stringify(values[d.id])} is not a valid value`); }
    this.binds = validBindings(data?.binds, this.problems);
    this.layout = typeof data?.layout === 'string' && (LAYOUTS[data.layout] || data.layout === 'custom') ? data.layout : 'wasd';
    if (!raw || this.problems.length) this.write(); // the first run (or a repaired file) is written out straight away
  }

  /** The settings of earlier versions, each kept under its own key: carried over once. */
  legacy() {
    const v = {}, get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
    try {
      const o = JSON.parse(get('islaRoja.settings') || 'null');
      if (o) {
        if (Number.isFinite(o.sens)) v.mouseSens = 0.5 + (o.sens - 1) * 0.125;
        if (Number.isFinite(o.hud)) v.hudScale = [80, 90, 100, 115, 130][o.hud - 1];
        if (Number.isFinite(o.vol)) v.volMaster = o.vol * 10;
        if (o.fps) v.perf = 'detailed';
      }
    } catch { /* nothing to carry over */ }
    const gfx = get('islaRoja.gfx'); if (gfx) v.gfxPreset = gfx;
    const evs = get('islaRoja.ev'); if (evs !== null && evs !== '') v.brightness = Number(evs);
    if (get('islaRoja.dynres') === '0') v.dynRes = false;
    const voice = get('islaRoja.voice'); if (voice !== null && voice !== '') v.volDialogue = [0, 40, 75, 100][Number(voice)];
    if (get('islaRoja.subs') === '0') v.subtitles = false;
    return v;
  }

  write() {
    if (this.noStorage) return;
    try { localStorage.setItem(KEY, JSON.stringify({ version: VERSION, values: { ...this.v, ...this.hold }, binds: this.binds, layout: this.layout })); }
    catch { this.noStorage = true; }
  }
  save() { if (!this.timer) this.timer = setTimeout(() => { this.timer = 0; this.write(); }, 300); }

  get(id) { return this.v[id]; }
  /** A graphics option's value in use: the player's own, or the preset's (`preset` is the level in use: low, medium, high, ultra). */
  eff(id, preset) { const d = DEF[id]; const v = this.v[id]; return v === null || v === undefined ? d.gfx?.[preset] : v; }
  get custom() { return SETTINGS.some((d) => d.gfx && this.v[d.id] !== null && this.v[d.id] !== undefined); }

  /** Change a setting. Returns the value it ended up with (validated). keep: false applies it without writing it down (display changes waiting to be confirmed). */
  set(id, value, { keep = true } = {}) {
    const d = DEF[id]; if (!d) return undefined;
    const v = validValue(d, value), old = this.v[id];
    if (v === old) return v;
    if (!keep && !(id in this.hold)) this.hold[id] = old;
    if (keep) delete this.hold[id];
    this.v[id] = v;
    if (id === 'gfxPreset') for (const s of SETTINGS) if (s.gfx) this.v[s.id] = null; // a preset sets every quality option
    this.save(); this.emit(id, v, old);
    return v;
  }
  /** A display change that was waiting: written down for good, or undone. */
  commit(id) { if (id in this.hold) { delete this.hold[id]; this.save(); } }
  revert(id) { if (id in this.hold) { const old = this.hold[id]; delete this.hold[id]; this.set(id, old); } }

  on(ids, fn) { this.subs.push({ ids: ids === '*' ? null : new Set([].concat(ids)), fn }); }
  emit(id, v, old) { for (const s of this.subs) if (!s.ids || s.ids.has(id)) { try { s.fn(id, v, old); } catch (e) { console.warn('setting', id, e); } } }

  /** Restore defaults: one tab, or everything. */
  reset(tab = null) {
    for (const d of SETTINGS) {
      if (d.type === 'note' || d.type === 'action' || d.derived) continue;
      if (tab === 'performance' ? !(PERF_IDS.has(d.id) || d.id === 'gfxPreset') : tab && d.tab !== tab) continue; // (the performance tab restores the options it lists, and the graphics level)
      if (d.id === 'gfxPreset') this.set(d.id, d.def);
      else this.set(d.id, d.gfx ? null : d.def);
    }
    if (!tab || tab === 'bindings') this.setBindings(defaultBindings(), 'wasd');
  }
  /** Everything as it is now (the settings screen opens), to undo the visit with restore(). */
  snapshot() { return { v: { ...this.v }, binds: JSON.parse(JSON.stringify(this.binds)), layout: this.layout }; }
  restore(s) {
    for (const [id, v] of Object.entries(s.v)) if (this.v[id] !== v && id !== 'gfxPreset') this.set(id, v);
    if (this.v.gfxPreset !== s.v.gfxPreset) { this.set('gfxPreset', s.v.gfxPreset); for (const d of SETTINGS) if (d.gfx && s.v[d.id] !== null) this.set(d.id, s.v[d.id]); }
    this.setBindings(s.binds, s.layout);
  }

  // ---------------------------------------------------------------- key bindings
  setBindings(b, layout = 'custom') { this.binds = b; this.layout = layout; this.save(); this.emit('binds', b); }
  /**
   * Bind `code` to slot 0 or 1 of an action's keys, or (slot 'pad') to its gamepad button. A code that another action already uses
   * where both can be pressed is swapped: that action gets this one's old key, so nothing is ever left without a control.
   * Returns { ok, swapped: actionId | null, reason }.
   */
  bind(id, slot, code) {
    const a = ACTION[id]; if (!a) return { ok: false, reason: 'unknown action' };
    const isPad = slot === 'pad';
    if (code !== null) {
      if (isPad ? !/^Pad\d{1,2}$/.test(code) : !bindable(code)) return { ok: false, reason: code === 'Escape' ? 'ESC is kept for pausing and going back' : 'that key is kept by the browser or the game' };
      if (!isPad && code.startsWith('Pad')) return { ok: false, reason: 'use the controller column for gamepad buttons' };
      if (isPad && !code.startsWith('Pad')) return { ok: false, reason: 'press a button on the controller' };
    }
    if (a.lock && slot === 0) return { ok: false, reason: 'ESC always pauses' };
    const b = JSON.parse(JSON.stringify(this.binds)), mine = b[id], old = isPad ? mine.pad : mine.keys[slot];
    if (code === null) { // clearing: allowed for the second key and the pad; the first key never goes empty
      if (!isPad && slot === 0 && !mine.keys[1]) return { ok: false, reason: 'every action keeps at least one key' };
      if (isPad) mine.pad = null; else { mine.keys[slot] = null; if (slot === 0) { mine.keys[0] = mine.keys[1]; mine.keys[1] = null; } }
      this.setBindings(b); return { ok: true, swapped: null };
    }
    if (old === code) return { ok: true, swapped: null };
    let swapped = null;
    for (const o of ACTIONS) {
      if (o.id === id || !overlap(o.ctx, a.ctx)) continue;
      const ob = b[o.id];
      if (isPad ? ob.pad === code : ob.keys.includes(code)) {
        if (o.lock && ob.keys[0] === code) return { ok: false, reason: 'that key is fixed' };
        if (isPad) ob.pad = old || null;
        else { const k = ob.keys.indexOf(code); ob.keys[k] = old || null; if (!ob.keys[0]) { ob.keys[0] = ob.keys[1]; ob.keys[1] = null; } }
        swapped = o.id;
      }
    }
    if (!isPad && mine.keys[1 - slot] === code) mine.keys[1 - slot] = old || null; // the same action's other key: the two swap places
    if (isPad) mine.pad = code; else mine.keys[slot] = code;
    if (!mine.keys[0]) { mine.keys[0] = mine.keys[1]; mine.keys[1] = null; }
    for (const o of ACTIONS) if (!b[o.id].keys[0] && !o.lock) return { ok: false, reason: `${o.label} would be left without a key` };
    const clash = conflicts(b)[0];
    if (clash) return { ok: false, reason: swapped ? `it belongs to “${ACTION[swapped].label}”, and giving that ${keyName(old) || "nothing"} instead would clash with “${ACTION[clash.a === swapped ? clash.b : clash.a].label}”` : `it would clash with “${ACTION[clash.a === id ? clash.b : clash.a].label}”` };
    this.setBindings(b);
    return { ok: true, swapped };
  }
}

export const store = new Store();
if (typeof window !== 'undefined') window.prefs = store; // for the console
