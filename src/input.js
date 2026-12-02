const down = new Set();
const pressed = new Set();
const BLOCK = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];

addEventListener('keydown', (e) => {
  if (!down.has(e.code)) pressed.add(e.code);
  down.add(e.code);
  if (BLOCK.includes(e.code) || (e.ctrlKey && /^(Key|Digit)/.test(e.code) && e.code !== 'KeyR')) e.preventDefault();
});
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => down.clear());

// Mouse buttons count as keys ('Mouse0', 'Mouse2') while the pointer is captured.
addEventListener('mousedown', (e) => {
  if (!document.pointerLockElement) return;
  const c = `Mouse${e.button}`; if (!down.has(c)) pressed.add(c); down.add(c);
});
addEventListener('mouseup', (e) => down.delete(`Mouse${e.button}`));
addEventListener('contextmenu', (e) => e.preventDefault());

let mouseX = 0, mouseY = 0;
addEventListener('mousemove', (e) => { if (document.pointerLockElement) { mouseX += e.movementX; mouseY += e.movementY; } });

export const Input = {
  down: (c) => down.has(c),
  any: (...cs) => cs.some((c) => down.has(c)),
  pressed: (c) => pressed.has(c),
  mouse: () => ({ x: mouseX, y: mouseY }),
  endFrame: () => { pressed.clear(); mouseX = mouseY = 0; },
};
