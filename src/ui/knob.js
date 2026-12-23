import { ROTATE_CCW } from './icons.js';

const STEP_DEGREES = 15;
const STEP_IDLE_MS = 450;
const WHEEL_IDLE_MS = 320;
const RADIUS = 66;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const MAX_LEDS = 5;

function teeth() {
  let out = '';
  for (let i = 0; i < 28; i++) {
    out += `<rect x="77" y="22" width="6" height="11" rx="2" transform="rotate(${(i * 360) / 28} 80 80)"/>`;
  }
  return out;
}

function ticks() {
  let out = '';
  for (let i = 0; i < 12; i++) {
    out += `<rect x="79" y="5" width="2" height="6" rx="1" transform="rotate(${i * 30} 80 80)"/>`;
  }
  return out;
}

/**
 * Knob da máquina do tempo. Ângulos em graus, positivos no sentido horário da tela.
 * Um gesto (arrasto, sequência de rodinha ou de passos) dispara no máximo um rewind.
 * Só o giro rebobina: o knob não tem clique nem atalho de teclado.
 */
export function createKnob(stage, { thresholdDegrees, onRewind, onTick }) {
  const root = document.createElement('div');
  root.className = 'knob idle';
  root.setAttribute('aria-label', 'Knob do rewind: gire no sentido anti-horário');
  root.innerHTML = `
    <svg class="knob-hint" viewBox="0 0 200 200" aria-hidden="true">
      <path d="M34.24 34.24A93 93 0 0 0 34.24 165.76"/>
      <path d="M40.6 172.1 29.29 170.71 39.19 160.81Z"/>
      <path d="M165.76 165.76A93 93 0 0 0 165.76 34.24"/>
      <path d="M159.4 27.88 170.71 29.29 160.81 39.19Z"/>
    </svg>
    <svg class="knob-dial" viewBox="0 0 160 160" aria-hidden="true">
      <defs>
        <radialGradient id="knob-copper" cx="38%" cy="30%" r="78%">
          <stop offset="0" stop-color="#ffd7a8"/>
          <stop offset="0.32" stop-color="#e08c45"/>
          <stop offset="0.72" stop-color="#8f461a"/>
          <stop offset="1" stop-color="#4a2209"/>
        </radialGradient>
        <radialGradient id="knob-cap" cx="40%" cy="32%" r="72%">
          <stop offset="0" stop-color="#3e7a71"/>
          <stop offset="1" stop-color="#0b2523"/>
        </radialGradient>
        <linearGradient id="knob-rim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#4d5059"/>
          <stop offset="1" stop-color="#15161c"/>
        </linearGradient>
      </defs>
      <circle cx="80" cy="80" r="76" fill="url(#knob-rim)"/>
      <g class="knob-ticks">${ticks()}</g>
      <circle class="knob-track" cx="80" cy="80" r="${RADIUS}"/>
      <circle class="knob-progress" cx="80" cy="80" r="${RADIUS}"
        stroke-dasharray="${CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${CIRCUMFERENCE.toFixed(2)}"
        transform="rotate(90 80 80) translate(160 0) scale(-1 1)"/>
      <g class="knob-body">
        <g class="knob-teeth">${teeth()}</g>
        <circle cx="80" cy="80" r="52" fill="url(#knob-copper)"/>
        <circle cx="80" cy="80" r="47" fill="none" stroke="#ffcf9a" stroke-opacity="0.35" stroke-width="1.5"/>
        <circle cx="80" cy="80" r="31" fill="url(#knob-cap)" stroke="#c27a3f" stroke-width="2.5"/>
        <path class="knob-glass" d="M70 64 h20 l-8.5 16 l8.5 16 h-20 l8.5 -16 z"/>
        <rect class="knob-notch" x="76.5" y="31" width="7" height="15" rx="3.5"/>
      </g>
    </svg>
    <div class="knob-leds"></div>
    <div class="knob-caption"><span class="knob-arrow">${ROTATE_CCW}</span><span class="knob-text">REWIND</span></div>
  `;
  stage.append(root);

  const body = root.querySelector('.knob-body');
  const progress = root.querySelector('.knob-progress');
  const leds = root.querySelector('.knob-leds');
  const text = root.querySelector('.knob-text');

  let angle = 0;
  let gestureCcw = 0;
  let fired = false;
  let deniedThisGesture = false;
  let gestures = 0;
  let dragging = null;
  let wheelTimer = 0;
  let stepTimer = 0;
  let wheelActive = false;
  let stepActive = false;
  let lastTickAngle = 0;
  let lastFrame = performance.now();
  let ledCount = -1;
  let ledLit = -1;
  const mode = { ready: false, rewinding: false, charges: 0, playing: false };

  function paint() {
    body.setAttribute('transform', `rotate(${angle.toFixed(2)} 80 80)`);
    const t = Math.min(1, gestureCcw / Math.max(1, thresholdDegrees()));
    progress.setAttribute('stroke-dashoffset', (CIRCUMFERENCE * (1 - t)).toFixed(2));
    root.style.setProperty('--turn', t.toFixed(3));
  }

  function beginGesture() {
    gestureCcw = 0;
    fired = false;
    deniedThisGesture = false;
    gestures += 1;
    root.classList.add('turning');
  }

  function endGesture() {
    root.classList.remove('turning');
    gestureCcw = 0;
    paint();
  }

  function turn(deltaDegrees) {
    if (!Number.isFinite(deltaDegrees) || deltaDegrees === 0) return;
    if (mode.rewinding) return;
    angle += deltaDegrees;
    gestureCcw = Math.max(0, gestureCcw - deltaDegrees);
    if (Math.abs(angle - lastTickAngle) >= 15) {
      lastTickAngle = angle;
      onTick?.();
    }
    if (!fired && gestureCcw >= thresholdDegrees()) {
      if (mode.ready) {
        fired = true;
        onRewind();
      } else if (!deniedThisGesture) {
        deniedThisGesture = true;
        onRewind();
      }
    }
    paint();
  }

  function center() {
    const rect = root.querySelector('.knob-dial').getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, r: rect.width / 2 };
  }

  function pointerAngle(event) {
    const c = center();
    const dx = event.clientX - c.x;
    const dy = event.clientY - c.y;
    return { degrees: (Math.atan2(dy, dx) * 180) / Math.PI, distance: Math.hypot(dx, dy), r: c.r };
  }

  root.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    root.setPointerCapture?.(event.pointerId);
    const start = pointerAngle(event);
    dragging = { id: event.pointerId, last: start.degrees };
    beginGesture();
  });

  root.addEventListener('pointermove', (event) => {
    if (!dragging || event.pointerId !== dragging.id) return;
    const current = pointerAngle(event);
    if (current.distance < current.r * 0.12) return;
    let delta = current.degrees - dragging.last;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    dragging.last = current.degrees;
    turn(delta);
  });

  const release = (event) => {
    if (!dragging || event.pointerId !== dragging.id) return;
    dragging = null;
    endGesture();
  };
  root.addEventListener('pointerup', release);
  root.addEventListener('pointercancel', release);
  root.addEventListener('lostpointercapture', release);

  root.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (!wheelActive) {
        wheelActive = true;
        beginGesture();
      }
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
      turn(Math.max(-40, Math.min(40, pixels * 0.35)));
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        wheelActive = false;
        endGesture();
      }, WHEEL_IDLE_MS);
    },
    { passive: false }
  );

  /** Encoder físico ou teste: passos negativos giram no sentido anti-horário. */
  function steps(count) {
    if (!stepActive) {
      stepActive = true;
      beginGesture();
    }
    turn(Number(count) * STEP_DEGREES);
    clearTimeout(stepTimer);
    stepTimer = setTimeout(() => {
      stepActive = false;
      endGesture();
    }, STEP_IDLE_MS);
    return { ccw: gestureCcw, fired };
  }

  window.addEventListener('rts:knob', (event) => steps(Number(event.detail?.steps) || 0));

  function flash(name, ms) {
    root.classList.remove(name);
    void root.offsetWidth;
    root.classList.add(name);
    setTimeout(() => root.classList.remove(name), ms);
  }

  function paintLeds(max, lit) {
    if (max !== ledCount) {
      ledCount = max;
      leds.innerHTML = '';
      for (let i = 0; i < Math.min(MAX_LEDS, max); i++) leds.append(document.createElement('i'));
      ledLit = -1;
    }
    if (lit === ledLit) return;
    ledLit = lit;
    [...leds.children].forEach((led, i) => led.classList.toggle('on', i < lit));
  }

  function setMode(next, maxCharges = 3) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    Object.assign(mode, next);
    root.classList.toggle('ready', mode.ready);
    root.classList.toggle('rewinding', mode.rewinding);
    root.classList.toggle('empty', mode.playing && mode.charges <= 0 && !mode.rewinding);
    root.classList.toggle('idle', !mode.playing);
    text.textContent = mode.rewinding ? 'REW' : mode.ready ? 'GIRE PARA VOLTAR' : mode.playing && mode.charges <= 0 ? 'SEM CARGA' : 'REWIND';
    paintLeds(maxCharges, mode.charges);
    if (mode.rewinding) {
      angle -= 720 * dt;
      paint();
    }
  }

  paint();

  return {
    root,
    steps,
    setMode,
    fired: () => flash('fired', 650),
    denied: () => flash('denied', 420),
    stats: () => ({ angle, gestureCcw, fired, gestures })
  };
}
