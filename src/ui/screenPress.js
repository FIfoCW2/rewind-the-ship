/**
 * Toque ou clique na cena: curto dispara o sonar ao soltar; apertado além de `holdSeconds`, acelera até soltar.
 * Segurar para acelerar não gasta o sonar.
 */
export function createScreenPress(target, { enabled, holdSeconds, onTap, onHold }) {
  const presses = new Map();
  let holding = false;

  function sync() {
    let next = false;
    for (const press of presses.values()) if (press.held) next = true;
    if (next === holding) return;
    holding = next;
    onHold(holding);
  }

  function end(pointerId, tap) {
    const press = presses.get(pointerId);
    if (!press) return;
    presses.delete(pointerId);
    clearTimeout(press.timer);
    if (tap && !press.held) onTap(press.source);
    sync();
  }

  target.addEventListener('pointerdown', (event) => {
    if (event.button > 0 || !enabled()) return;
    end(event.pointerId, false);
    target.setPointerCapture?.(event.pointerId);
    const press = { source: event.pointerType === 'touch' ? 'toque' : 'clique', held: false, timer: 0 };
    press.timer = setTimeout(() => {
      press.held = true;
      sync();
    }, Math.max(0, holdSeconds()) * 1000);
    presses.set(event.pointerId, press);
  });
  target.addEventListener('pointerup', (event) => end(event.pointerId, true));
  target.addEventListener('pointercancel', (event) => end(event.pointerId, false));
  target.addEventListener('lostpointercapture', (event) => end(event.pointerId, false));
  // No Android, o toque longo abriria o menu de contexto em cima do jogo.
  target.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('blur', () => {
    for (const id of [...presses.keys()]) end(id, false);
  });

  return {
    get holding() {
      return holding;
    }
  };
}
