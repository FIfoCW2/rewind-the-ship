const DEAD_ZONE = 0.14;

/** Direcional analógico para toque. Aparece em telas de toque ou no primeiro toque. */
export function createTouchPad(stage, pilotInput) {
  const pad = document.createElement('div');
  pad.className = 'touch-pad';
  pad.setAttribute('aria-hidden', 'true');
  pad.innerHTML = '<div class="touch-ring"></div><div class="touch-thumb"></div>';
  stage.append(pad);
  const thumb = pad.querySelector('.touch-thumb');

  const show = () => document.body.classList.add('touch');
  if (matchMedia('(pointer: coarse)').matches) show();
  window.addEventListener('touchstart', show, { once: true, passive: true });

  let active = null;

  function steer(event) {
    const rect = pad.getBoundingClientRect();
    const radius = rect.width / 2;
    let dx = (event.clientX - (rect.left + radius)) / radius;
    let dy = (event.clientY - (rect.top + radius)) / radius;
    const length = Math.hypot(dx, dy);
    if (length > 1) {
      dx /= length;
      dy /= length;
    }
    thumb.style.transform = `translate(${(dx * radius * 0.55).toFixed(1)}px, ${(dy * radius * 0.55).toFixed(1)}px)`;
    if (length < DEAD_ZONE) pilotInput.setTouch(0, 0);
    else pilotInput.setTouch(dx, -dy);
  }

  pad.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    pad.setPointerCapture?.(event.pointerId);
    active = event.pointerId;
    pad.classList.add('active');
    steer(event);
  });
  pad.addEventListener('pointermove', (event) => {
    if (event.pointerId === active) steer(event);
  });
  const release = (event) => {
    if (event.pointerId !== active) return;
    active = null;
    pad.classList.remove('active');
    thumb.style.transform = '';
    pilotInput.releaseTouch();
  };
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);
  pad.addEventListener('lostpointercapture', release);

  return { pad };
}
