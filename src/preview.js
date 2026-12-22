/** Expressões do montador, em tempo absoluto. f = 1 + 24t. */

export function frameAt(time) {
  return 1 + 24 * time;
}

export function travelAt(time, state) {
  return state.percurso + state.animar * state.velocidade * time;
}

export function bobAt(time, state) {
  return 0.16 * state.animar * Math.sin(0.07 * frameAt(time));
}

export function flapAt(time, state) {
  return 22 + state.animar * state.batimento * Math.sin(0.38 * (frameAt(time) - 1));
}

export function pulleyAt(time, state) {
  return state.animar * 0.045 * (frameAt(time) - 1);
}

/** Sempre a partir da escala original, para a tempestade não acumular. */
export function electricalFactor(time, phase, tempestade) {
  const frame = frameAt(time);
  return 0.1 + tempestade * (0.65 + 0.35 * Math.sin(0.35 * frame + phase));
}
