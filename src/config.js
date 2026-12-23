/** Passo fixo da simulação: o mesmo percurso a 30, 60 ou 120 fps. */
export const SIM_STEP_SECONDS = 1 / 120;

/** Uma amostra de histórico a cada 2 passos, ou seja, 60 estados por segundo. */
export const HISTORY_STRIDE = 2;

/** Parâmetros iniciais de balanceamento. Todos podem ser mudados no painel técnico. */
export const REWIND_DEFAULTS = Object.freeze({
  lives: 1,
  startCharges: 0,
  chargesPerHeart: 1,
  maxCharges: 3,
  recoveryWindowSeconds: 3,
  historySeconds: 8,
  rewindBackSeconds: 3,
  minRewindBackSeconds: 0.5,
  rewindPlaybackSeconds: 1,
  rewindWindupSeconds: 1.8,
  protectionSeconds: 1,
  impactBeatSeconds: 1.1,
  knobThresholdDegrees: 120,
  sonarCooldownSeconds: 0.75,
  sonarRange: 15,
  sonarSpeed: 60,
  sonarConeDegrees: 28,
  scrollSpeed: 12,
  pilotSpeed: 14,
  boostMultiplier: 1.8,
  boostHoldSeconds: 0.2,
  tempestade: 0.8
});

export function createGameConfig(overrides = {}) {
  return { ...REWIND_DEFAULTS, ...overrides };
}

export function historyCapacity(config) {
  return Math.ceil((config.historySeconds / SIM_STEP_SECONDS) / HISTORY_STRIDE) + 1;
}
