// Input translation only: raw keyboard/mouse events become intents
// (a held direction, a clicked cell, a command) that main.js acts on.
// Keeping this separate means movement rules never tangle with DOM events.

const KEY_DIRS = {
  arrowup: [0, -1], w: [0, -1],
  arrowdown: [0, 1], s: [0, 1],
  arrowleft: [-1, 0], a: [-1, 0],
  arrowright: [1, 0], d: [1, 0],
};

export function attachInput(canvas, handlers) {
  const held = []; // stack of held directions; most recent wins, releasing falls back
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (KEY_DIRS[k]) {
      e.preventDefault();
      if (!held.includes(k)) held.push(k);
      handlers.onDirection(KEY_DIRS[k]);
    } else if (k === "p" || k === "escape") handlers.onPause();
    else if (k === "r") handlers.onRestart();
    else if (k === "m") handlers.onMute();
    else if (k === "enter" || k === " ") handlers.onConfirm();
  });
  window.addEventListener("keyup", (e) => {
    const k = e.key.toLowerCase();
    const i = held.indexOf(k);
    if (i >= 0) held.splice(i, 1);
    const top = held[held.length - 1];
    handlers.onDirection(top ? KEY_DIRS[top] : null);
  });
  canvas.addEventListener("pointerdown", (e) => {
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
    handlers.onClick(px, py);
  });
  return {
    heldDirection() {
      const top = held[held.length - 1];
      return top ? KEY_DIRS[top] : null;
    },
  };
}
