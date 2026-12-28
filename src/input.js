// Input: the keyboard, the mouse and a gamepad, read by the game as named actions ('jump', 'accelerate', 'fire') so that every control
// can be rebound in the settings (prefs.js keeps the bindings, settings.js hands them over with setBindings()).
//
//   keys      every action has up to two keys (or mouse buttons: 'Mouse0' left, 'Mouse2' right) and one gamepad button ('Pad0'..'Pad15',
//             the browser's "standard" layout: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back, 9 Start, 10 LS, 11 RS, 12-15 D-pad).
//   contexts  'foot' and 'vehicle' controls may share a key (Space jumps on foot and is the handbrake in a car); 'both' is used in either,
//             'general' everywhere. Two actions conflict when they share a key and their contexts meet (see conflicts()).
//   modes     sprint and aim can be held or toggled (setModes); a toggled action stays on until it is pressed
//             again or unlatch()ed (crouch and the weapon wheel have their own hold/toggle, in player.js and combat.js).
//   sticks    the left stick moves and steers (axis()), the right stick turns the camera (look()) and points in the weapon wheel (mouse()).
//
// The raw keys (Input.down / pressed / any with a KeyboardEvent.code) are still there for the menus, the map and the shops, which use
// fixed keys. Menus also understand the gamepad through menu('ok' | 'back' | 'up' | ...).

export const ACTIONS = [
  // general
  { id: 'pause', ctx: 'general', label: 'Pause', keys: ['Escape', 'KeyP'], pad: 'Pad9', lock: 'Escape' },
  { id: 'map', ctx: 'general', label: 'City map', keys: ['KeyM'], pad: 'Pad8' },
  { id: 'camera', ctx: 'general', label: 'Camera distance', keys: ['KeyC'], pad: 'Pad11' },
  { id: 'mute', ctx: 'general', label: 'Mute all sound', keys: ['KeyK'] },
  { id: 'fps', ctx: 'general', label: 'Performance overlay', keys: ['F3'] },
  // on foot
  { id: 'forward', ctx: 'foot', label: 'Move forward', keys: ['KeyW', 'ArrowUp'], stick: 'ly-' },
  { id: 'back', ctx: 'foot', label: 'Move back', keys: ['KeyS', 'ArrowDown'], stick: 'ly+' },
  { id: 'left', ctx: 'foot', label: 'Move left', keys: ['KeyA', 'ArrowLeft'], stick: 'lx-' },
  { id: 'right', ctx: 'foot', label: 'Move right', keys: ['KeyD', 'ArrowRight'], stick: 'lx+' },
  { id: 'sprint', ctx: 'foot', label: 'Run', keys: ['ShiftLeft', 'ShiftRight'], pad: 'Pad0', mode: 'sprintMode' },
  { id: 'jump', ctx: 'foot', label: 'Jump', keys: ['Space'], pad: 'Pad2' },
  { id: 'crouch', ctx: 'foot', label: 'Crouch', keys: ['ControlLeft', 'ControlRight'], pad: 'Pad10' },
  { id: 'aim', ctx: 'foot', label: 'Aim · strong machete cut', keys: ['Mouse2'], pad: 'Pad6', mode: 'aimMode' },
  { id: 'fire', ctx: 'foot', label: 'Shoot · punch · slash', keys: ['Mouse0'], pad: 'Pad7' },
  { id: 'reload', ctx: 'foot', label: 'Reload', keys: ['KeyR'], pad: 'Pad1' },
  { id: 'interact', ctx: 'both', label: 'Get in / out of a car', keys: ['KeyF'], pad: 'Pad3' },
  { id: 'bag', ctx: 'foot', label: 'Pick up / set down the bag', keys: ['KeyG'], pad: 'Pad12' },
  { id: 'wheel', ctx: 'both', label: 'Weapon wheel', keys: ['Tab'], pad: 'Pad14' },
  // vehicle
  { id: 'accelerate', ctx: 'vehicle', label: 'Accelerate', keys: ['KeyW', 'ArrowUp'], pad: 'Pad7' },
  { id: 'brake', ctx: 'vehicle', label: 'Brake · reverse', keys: ['KeyS', 'ArrowDown'], pad: 'Pad6' },
  { id: 'steerLeft', ctx: 'vehicle', label: 'Steer left', keys: ['KeyA', 'ArrowLeft'], stick: 'lx-' },
  { id: 'steerRight', ctx: 'vehicle', label: 'Steer right', keys: ['KeyD', 'ArrowRight'], stick: 'lx+' },
  { id: 'handbrake', ctx: 'vehicle', label: 'Handbrake', keys: ['Space'], pad: 'Pad0' },
  { id: 'shiftUp', ctx: 'vehicle', label: 'Shift up (manual cars)', keys: ['KeyE'], pad: 'Pad12' },
  { id: 'shiftDown', ctx: 'vehicle', label: 'Shift down (manual cars)', keys: ['KeyQ'], pad: 'Pad13' },
  { id: 'resetCar', ctx: 'vehicle', label: 'Put the car back on the road', keys: ['KeyR'], pad: 'Pad1' },
  { id: 'wheelie', ctx: 'vehicle', label: 'Wheelie (motorbikes)', keys: ['ControlLeft', 'ControlRight'], pad: 'Pad2' },
  { id: 'vehAim', ctx: 'vehicle', label: 'Lean out and aim', keys: ['Mouse2'], pad: 'Pad4', mode: 'aimMode' },
  { id: 'vehFire', ctx: 'vehicle', label: 'Shoot from the car', keys: ['Mouse0'], pad: 'Pad5' },
  { id: 'horn', ctx: 'vehicle', label: 'Horn', keys: ['KeyH'] },
  { id: 'radio', ctx: 'vehicle', label: 'Car radio: next station', keys: ['KeyT'], pad: 'Pad15' },
  { id: 'song', ctx: 'vehicle', label: 'Car radio: next song', keys: ['KeyY'], pad: 'Pad10' },
];
export const ACTION = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
/** Keys that can never be bound: the browser and the system own them, Escape is the fixed half of Pause, 1-8 pick the weapons. */
export const RESERVED = new Set(['Escape', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'ContextMenu', 'PrintScreen',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8']);
export const overlap = (a, b) => a === 'general' || b === 'general' || a === b || a === 'both' || b === 'both';
const CODE_RE = /^(Key[A-Z]|Digit\d|Numpad\w+|F\d{1,2}|Mouse[0-4]|Pad\d{1,2}|Arrow\w+|Shift\w+|Control\w+|Alt\w+|Space|Tab|Enter|Backspace|CapsLock|Minus|Equal|Bracket\w+|Semicolon|Quote|Backquote|Backslash|Comma|Period|Slash|Insert|Delete|Home|End|Page\w+|IntlBackslash)$/;
/** Can this code be bound at all? */
export const bindable = (c) => typeof c === 'string' && CODE_RE.test(c) && !RESERVED.has(c);

/** The default bindings, as settings store them: { action: { keys: [primary, secondary], pad } }. */
export function defaultBindings() {
  return Object.fromEntries(ACTIONS.map((a) => [a.id, { keys: [a.keys[0] || null, a.keys[1] || null], pad: a.pad || null }]));
}
/** Every pair of actions that share a key or button where both can be used at once: [{ code, a, b }]. */
export function conflicts(binds) {
  const out = [];
  for (let i = 0; i < ACTIONS.length; i++) for (let j = i + 1; j < ACTIONS.length; j++) {
    const A = ACTIONS[i], B = ACTIONS[j]; if (!overlap(A.ctx, B.ctx)) continue;
    const ca = [...(binds[A.id]?.keys || []), binds[A.id]?.pad].filter(Boolean), cb = new Set([...(binds[B.id]?.keys || []), binds[B.id]?.pad].filter(Boolean));
    for (const c of ca) if (cb.has(c)) out.push({ code: c, a: A.id, b: B.id });
  }
  return out;
}
/** A key code as a short label for the screen. */
export function keyName(code) {
  if (!code) return '—';
  const PAD = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'BACK', 'START', 'L-STICK', 'R-STICK', 'D-PAD ↑', 'D-PAD ↓', 'D-PAD ←', 'D-PAD →'];
  if (code.startsWith('Pad')) return PAD[+code.slice(3)] ?? code;
  const N = { Mouse0: 'LEFT CLICK', Mouse1: 'MIDDLE CLICK', Mouse2: 'RIGHT CLICK', Mouse3: 'MOUSE 4', Mouse4: 'MOUSE 5', Space: 'SPACE', Escape: 'ESC', Tab: 'TAB', Enter: 'ENTER', Backspace: 'BACKSPACE',
    ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT', ControlLeft: 'L-CTRL', ControlRight: 'R-CTRL', AltLeft: 'L-ALT', AltRight: 'R-ALT', CapsLock: 'CAPS',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`',
    Backslash: '\\', Comma: ',', Period: '.', Slash: '/', Insert: 'INS', Delete: 'DEL', Home: 'HOME', End: 'END', PageUp: 'PG UP', PageDown: 'PG DN' };
  return N[code] || code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'NUM ').toUpperCase();
}

// ---------------------------------------------------------------- raw state
const down = new Set();
const pressed = new Set();
const BLOCK = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
let capture = null; // the settings screen waiting for a key to bind: it gets the next key, mouse button or pad button instead of the game

addEventListener('keydown', (e) => {
  if (capture && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); const f = capture; capture = null; f(e.code); return; }
  if (!down.has(e.code)) pressed.add(e.code);
  down.add(e.code);
  if (BLOCK.includes(e.code) || e.code === 'F3' || (e.ctrlKey && /^(Key|Digit)/.test(e.code) && (e.code !== 'KeyR' || document.pointerLockElement))) e.preventDefault();   // (crouched on Ctrl, R is the game's: the page is not to load again)
}, true);
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => { down.clear(); });

// Mouse buttons count as keys ('Mouse0', 'Mouse2') while the pointer is captured (and for the binding capture).
addEventListener('mousedown', (e) => {
  if (capture) { if (e.target?.closest?.('[data-capture-ignore]')) return; e.preventDefault(); e.stopImmediatePropagation(); const f = capture; capture = null; f(`Mouse${e.button}`); return; }
  if (!document.pointerLockElement) return;
  const c = `Mouse${e.button}`; if (!down.has(c)) pressed.add(c); down.add(c);
}, true);
addEventListener('mouseup', (e) => down.delete(`Mouse${e.button}`));
addEventListener('contextmenu', (e) => e.preventDefault());

let mouseX = 0, mouseY = 0;
addEventListener('mousemove', (e) => { if (document.pointerLockElement) { mouseX += e.movementX; mouseY += e.movementY; } });

// ---------------------------------------------------------------- tuning (settings.js sets it)
const opt = {
  sens: 1, sensX: 1, sensY: 1, invertX: false, invertY: false, smooth: 0,
  pad: true, padSens: 1, padInvertY: false, dead: 0.15, rumble: 0.7,
};
let binds = defaultBindings(), modes = {}, byCode = new Map();
const latched = new Set();
function index() {
  byCode = new Map();
  for (const a of ACTIONS) for (const c of [...(binds[a.id]?.keys || []), binds[a.id]?.pad]) if (c) (byCode.get(c) || byCode.set(c, []).get(c)).push(a.id);
}
index();

// ---------------------------------------------------------------- gamepad
const pad = { on: false, gp: null, axes: [0, 0, 0, 0], val: new Float32Array(17), last: 0, nav: { y: 0, x: 0 } };
function deadzone(x, y, dz) {
  const m = Math.hypot(x, y); if (m <= dz) return [0, 0];
  const k = Math.min(1, (m - dz) / (1 - dz)) / m; return [x * k, y * k];
}
function readPad() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  let gp = null; for (const g of list || []) if (g && g.connected) { gp = g; break; }
  pad.gp = gp; pad.on = !!gp && opt.pad;
  if (!pad.on) { for (let i = 0; i < 17; i++) if (pad.val[i]) { pad.val[i] = 0; down.delete(`Pad${i}`); } pad.axes.fill(0); return; }
  const a = gp.axes, [lx, ly] = deadzone(a[0] || 0, a[1] || 0, opt.dead), [rx, ry] = deadzone(a[2] || 0, a[3] || 0, opt.dead);
  pad.axes[0] = lx; pad.axes[1] = ly; pad.axes[2] = rx; pad.axes[3] = ry;
  for (let i = 0; i < Math.min(17, gp.buttons.length); i++) {
    const b = gp.buttons[i], v = typeof b === 'object' ? (b.value || (b.pressed ? 1 : 0)) : +b || 0, c = `Pad${i}`, was = pad.val[i] > 0.5;
    pad.val[i] = v;
    if (v > 0.5 && !was) {
      if (capture) { const f = capture; capture = null; down.add(c); f(c); continue; }
      pressed.add(c); down.add(c);
    } else if (v <= 0.5 && was) down.delete(c);
  }
  if (lx || ly || rx || ry || pad.val.some((v) => v > 0.2)) pad.last = performance.now();
  // the left stick as menu arrows: one step per push
  for (const [k, v] of [['y', ly], ['x', lx]]) {
    const d = v > 0.6 ? 1 : v < -0.6 ? -1 : 0, n = pad.nav;
    if (d && d !== n[k]) { n[k] = d; pressed.add(`PadNav${k}${d > 0 ? '+' : '-'}`); }
    else if (!d) n[k] = 0;
  }
}

const smoothed = { x: 0, y: 0 };
export const Input = {
  // raw codes (menus, the map, the shops)
  down: (c) => down.has(c),
  any: (...cs) => cs.some((c) => down.has(c)),
  pressed: (c) => pressed.has(c),
  /** Mouse movement this frame in pixels (and the right stick, for the weapon wheel). */
  mouse: () => ({ x: mouseX + pad.axes[2] * 14, y: mouseY + pad.axes[3] * 14 }),

  // actions
  /** Is the action held (or latched on, for a toggled one)? */
  held(id) {
    const a = ACTION[id]; if (!a) return false;
    if (a.mode && modes[a.mode] === 'toggle') return latched.has(id);
    return this.raw(id);
  },
  /** Are the action's keys physically down, whatever its hold/toggle mode? */
  raw(id) {
    const b = binds[id]; if (!b) return false;
    for (const c of b.keys) if (c && down.has(c)) return true;
    if (b.pad && pad.on && down.has(b.pad)) return true;
    return this.stick(ACTION[id]?.stick) > 0.5;
  },
  /** Was the action pressed this frame? */
  hit(id) {
    const b = binds[id]; if (!b) return false;
    for (const c of b.keys) if (c && pressed.has(c)) return true;
    return !!(b.pad && pad.on && pressed.has(b.pad));
  },
  /** How far the action is pushed, 0..1: a key is all or nothing, a trigger or a stick is in between. */
  value(id) {
    const b = binds[id]; if (!b) return 0;
    for (const c of b.keys) if (c && down.has(c)) return 1;
    let v = 0;
    if (b.pad && pad.on) { const x = pad.val[+b.pad.slice(3)] || 0; v = x > 0.06 ? x : 0; }
    return Math.max(v, this.stick(ACTION[id]?.stick));
  },
  stick(s) {
    if (!s || !pad.on) return 0;
    const v = pad.axes[(s[0] === 'l' ? 0 : 2) + (s[1] === 'x' ? 0 : 1)];
    return s[2] === '+' ? Math.max(0, v) : Math.max(0, -v);
  },
  /** -1..1 from two opposite actions (keys and the stick). */
  axis(neg, pos) { return Math.max(-1, Math.min(1, this.value(pos) - this.value(neg))); },
  /** A toggled action is switched off (he stopped moving, got into a car...). */
  unlatch(id) { latched.delete(id); },
  latched: (id) => latched.has(id),

  /** The camera's turn this frame, in mouse pixels: the mouse with its sensitivity, inversion and smoothing, plus the right stick. */
  look(dt = 1 / 60) {
    let x = mouseX * opt.sens * opt.sensX * (opt.invertX ? -1 : 1), y = mouseY * opt.sens * opt.sensY * (opt.invertY ? -1 : 1);
    if (opt.smooth > 0) { const k = Math.pow(opt.smooth, dt * 60); smoothed.x = smoothed.x * k + x * (1 - k); smoothed.y = smoothed.y * k + y * (1 - k); x = smoothed.x; y = smoothed.y; }
    if (pad.on) { // the stick turns at up to ~250°/s at 1×, on a curve so that small pushes aim finely
      const rx = pad.axes[2], ry = pad.axes[3], m = Math.hypot(rx, ry), c = m > 0 ? Math.pow(m, 1.6) / m : 0;
      x += rx * c * 1750 * dt * opt.padSens; y += ry * c * 1100 * dt * opt.padSens * (opt.padInvertY ? -1 : 1);
    }
    return { x, y };
  },

  /** Menu navigation from the keyboard and the gamepad: 'ok', 'back', 'up', 'down', 'left', 'right', 'prev', 'next', 'reset'. */
  menu(what) {
    const p = (c) => pressed.has(c);
    switch (what) {
      case 'ok': return p('Enter') || p('NumpadEnter') || p('Pad0');
      case 'back': return p('Escape') || p('Backspace') || p('Pad1');
      case 'up': return p('ArrowUp') || p('Pad12') || p('PadNavy-');
      case 'down': return p('ArrowDown') || p('Pad13') || p('PadNavy+');
      case 'left': return p('ArrowLeft') || p('Pad14') || p('PadNavx-');
      case 'right': return p('ArrowRight') || p('Pad15') || p('PadNavx+');
      case 'prev': return p('Pad4') || p('PageUp');
      case 'next': return p('Pad5') || p('PageDown');
      case 'reset': return p('Pad3') || p('Delete');
      case 'start': return p('Pad9');
      default: return false;
    }
  },
  /** Was the gamepad used in the last few seconds (the mouse hint is then not shown)? */
  get padActive() { return pad.on && performance.now() - pad.last < 8000; },
  get padConnected() { return !!pad.gp; },
  get padName() { return pad.gp?.id || ''; },

  /** A rumble on the gamepad: strong (low) and weak (high) motors 0..1, for `ms` milliseconds; scaled by the vibration setting. */
  rumble(strong, weak = strong, ms = 150) {
    const a = pad.gp?.vibrationActuator; if (!a || !pad.on || opt.rumble <= 0) return;
    try { a.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong * opt.rumble), weakMagnitude: Math.min(1, weak * opt.rumble) })?.catch?.(() => {}); } catch { /* no rumble */ }
  },

  // settings
  setBindings(b) { binds = b; index(); },
  setModes(m) { modes = { ...m }; for (const id of [...latched]) if (modes[ACTION[id]?.mode] !== 'toggle') latched.delete(id); },
  setOptions(o) { Object.assign(opt, o); },
  /** The next key, mouse button or pad button goes to `fn(code)` instead of the game (the settings screen's key binding). */
  captureNext(fn) { capture = fn; },
  cancelCapture() { capture = null; },
  get capturing() { return !!capture; },
  /** The action(s) a code is bound to. */
  actionsFor: (c) => byCode.get(c) || [],
  binding: (id) => binds[id],

  /** Start of a frame: read the gamepad and work out the toggled actions. */
  poll() {
    readPad();
    for (const a of ACTIONS) if (a.mode && modes[a.mode] === 'toggle' && this.hit(a.id)) { if (latched.has(a.id)) latched.delete(a.id); else latched.add(a.id); }
  },
  endFrame: () => { pressed.clear(); mouseX = mouseY = 0; },
  /** Forget the mouse movement gathered since the last frame (and the smoothing's memory of it): after the game has stood still for a moment, the
   *  moves made meanwhile all arrive at once and would swing the camera a long way to one side. */
  dropLook: () => { mouseX = mouseY = 0; smoothed.x = smoothed.y = 0; },
};

/** Stands in for Input while nobody may act (he is dying, or walking himself to a car door). */
export const IDLE = {
  pressed: () => false, down: () => false, any: () => false, mouse: () => ({ x: 0, y: 0 }),
  held: () => false, raw: () => false, hit: () => false, value: () => 0, axis: () => 0, look: () => ({ x: 0, y: 0 }), unlatch() {}, latched: () => false,
};
