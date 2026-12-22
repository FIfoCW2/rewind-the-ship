import { SIM_STEP_SECONDS } from '../config.js';
import { shipY, snapshotSim, stepSimulation } from './simulation.js';

const CANDIDATES = [
  { x: 0, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
  { x: 0.7071, y: 0.7071 },
  { x: 0.7071, y: -0.7071 },
  { x: -0.7071, y: 0.7071 },
  { x: -0.7071, y: -0.7071 },
  { x: 1, y: 0 },
  { x: -1, y: 0 }
];
const HORIZON_SECONDS = 1.6;
const REPLAN_STEPS = 6;

/**
 * Piloto de teste: simula cópias do estado à frente para cada intenção e fica com a que
 * evita dano por mais tempo, preferindo corações e o meio do corredor. Só para testes.
 */
export function createAutopilot(course, config) {
  const horizon = Math.round(HORIZON_SECONDS / SIM_STEP_SECONDS);
  const events = [];
  let current = CANDIDATES[0];
  let hold = 0;

  function score(sim, intent, collected) {
    const copy = snapshotSim(sim);
    copy.ship.invuln = 0;
    const ctx = { course, config, collected, events };
    let hearts = 0;
    for (let step = 1; step <= horizon; step++) {
      events.length = 0;
      stepSimulation(copy, step <= horizon * 0.6 ? intent : CANDIDATES[0], SIM_STEP_SECONDS, ctx);
      for (const event of events) {
        if (event.type === 'hit') return step;
        if (event.type === 'heart') hearts = 1;
      }
    }
    return horizon * 2 + hearts * 40 - Math.abs(shipY(copy) - 9.5) * 2 - Math.abs(copy.ship.ox - 2) * 0.5;
  }

  return function plan(sim, collected) {
    if (hold > 0) {
      hold -= 1;
      return current;
    }
    let best = current;
    let bestScore = -Infinity;
    for (const intent of CANDIDATES) {
      const value = score(sim, intent, collected) + (intent === current ? 3 : 0);
      if (value > bestScore) {
        bestScore = value;
        best = intent;
      }
    }
    current = best;
    hold = REPLAN_STEPS;
    return current;
  };
}
