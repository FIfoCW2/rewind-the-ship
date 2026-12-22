/** Ícones em SVG embutido. Herdam a cor do texto (currentColor). */

const CCW_ARC = 'M18.93 16A8 8 0 1 0 5.07 16';
const CCW_HEAD = 'M6.67 18.77 2.82 17.3 7.32 14.7Z';

/** Seta curva no sentido anti-horário: o gesto que rebobina. */
export const ROTATE_CCW = `<svg class="icon icon-ccw" viewBox="0 0 24 24" aria-hidden="true">
  <path d="${CCW_ARC}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
  <path d="${CCW_HEAD}" fill="currentColor"/>
</svg>`;

/** Knob de cobre com a seta de giro em volta. */
export const KNOB_TURN = `<svg class="icon icon-knob" viewBox="0 0 24 24" aria-hidden="true">
  <path d="${CCW_ARC}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <path d="${CCW_HEAD}" fill="currentColor"/>
  <circle cx="12" cy="12" r="4.4" fill="#e08c45" stroke="#ffd7a8" stroke-width="0.8"/>
  <path d="M12 8.6v3" stroke="#fff3e0" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

/** Sonar: ponto de origem e três arcos de traço fino para frente. */
export const SONAR = `<svg class="icon icon-sonar" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round">
  <circle cx="4.5" cy="12" r="1.8" fill="currentColor" stroke="none"/>
  <path class="sonar-arc" d="M8.25 8.25A5.3 5.3 0 0 1 8.25 15.75" stroke-width="1.3"/>
  <path class="sonar-arc" d="M11.08 5.42A9.3 9.3 0 0 1 11.08 18.58" stroke-width="1.2"/>
  <path class="sonar-arc" d="M13.9 2.6A13.3 13.3 0 0 1 13.9 21.4" stroke-width="1.1"/>
</svg>`;

/** Avanço rápido da fita (▶▶): segurar a tela acelera a nave. */
export const FAST_FORWARD = `<svg class="icon icon-ff" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M2.5 5.5 12 12l-9.5 6.5ZM12 5.5 21.5 12 12 18.5Z" fill="currentColor"/>
</svg>`;
