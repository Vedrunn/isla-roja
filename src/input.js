const down = new Set();
const pressed = new Set();
const BLOCK = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];

addEventListener('keydown', (e) => {
  if (!down.has(e.code)) pressed.add(e.code);
  down.add(e.code);
  if (BLOCK.includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => down.clear());

export const Input = {
  down: (c) => down.has(c),
  any: (...cs) => cs.some((c) => down.has(c)),
  pressed: (c) => pressed.has(c),
  endFrame: () => pressed.clear(),
};
