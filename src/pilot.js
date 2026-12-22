const CODES = {
  KeyE: 'spin',
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'back',
  ArrowLeft: 'back',
  KeyD: 'forward',
  ArrowRight: 'forward',
  ShiftLeft: 'boost',
  ShiftRight: 'boost'
};

export function createPilotInput() {
  const held = new Set();
  const touch = { x: 0, y: 0, active: false };
  let screenBoost = false;
  let spinPulse = false;
  const onKeyDown = (event) => {
    if (isTyping(event)) return;
    const slot = CODES[event.code];
    if (!slot) return;
    held.add(slot);
    event.preventDefault();
  };
  const onKeyUp = (event) => {
    const slot = CODES[event.code];
    if (slot) held.delete(slot);
  };
  const clear = () => {
    held.clear();
    touch.active = false;
    screenBoost = false;
    spinPulse = false;
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clear);

  const boosting = () => screenBoost || held.has('boost');

  /** Teclas valem ±1 por eixo; o toque é analógico. Diagonais saem com comprimento 1. */
  function intent() {
    let x = (held.has('forward') ? 1 : 0) - (held.has('back') ? 1 : 0);
    let y = (held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0);
    if (touch.active) {
      x += touch.x;
      y += touch.y;
    }
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    const spin = held.has('spin') || spinPulse;
    spinPulse = false;
    return { x, y, boost: boosting(), spin };
  }

  function setTouch(x, y) {
    touch.active = true;
    touch.x = x;
    touch.y = y;
  }

  function releaseTouch() {
    touch.active = false;
    touch.x = 0;
    touch.y = 0;
  }

  return {
    intent,
    setTouch,
    spin() { spinPulse = true; },
    releaseTouch,
    setBoost(on) {
      screenBoost = Boolean(on);
    },
    get boosting() {
      return boosting();
    },
    clear,
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
    }
  };
}

export function isTyping(event) {
  const tag = event.target?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable;
}
