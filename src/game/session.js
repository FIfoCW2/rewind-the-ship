import { HISTORY_STRIDE, SIM_STEP_SECONDS, historyCapacity } from '../config.js';
import { createHistory, findRewindTarget } from './history.js';
import { collectHeart, consumeCharge, createLedger } from './ledger.js';
import {
  createSimState,
  isSafeState,
  restoreSim,
  shipX,
  snapshotSim,
  spawnDebugAsteroid,
  spawnDebugProjectile,
  stepSimulation
} from './simulation.js';

const MAX_STEPS_PER_FRAME = 30;
const MAX_FRAME_SECONDS = 0.25;
const EPSILON = 1e-9;
const ZERO_INPUT = Object.freeze({ x: 0, y: 0 });

const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (t) => t * t * (3 - 2 * t);

/**
 * Máquina de estados da partida: title → playing ⇄ paused, playing → impact → winding → rewinding → playing,
 * impact → gameover, playing → victory. `requestRewind` é a única entrada do rewind (o knob).
 * Em `winding` o mundo fica parado enquanto a ampulheta gira; só depois o histórico é reproduzido.
 */
export function createSession({ course, config }) {
  let sim = createSimState(course, config);
  let ledger = createLedger(config);
  const history = createHistory(historyCapacity(config));
  const pending = [];
  const stepEvents = [];
  const ctx = { course, config, collected: ledger.collected, events: stepEvents };
  const startX = shipX(sim);
  const blended = { ship: {} };
  let sonarQueued = false;

  const session = {
    phase: 'title',
    course,
    config,
    history,
    accumulator: 0,
    realTime: 0,
    resumeAt: -Infinity,
    impact: null,
    rewind: null,
    outcome: null,
    stats: { hits: 0, rewinds: 0, denied: 0 },
    get sim() {
      return sim;
    },
    get ledger() {
      return ledger;
    },
    start,
    pause,
    resume,
    togglePause,
    frame,
    requestRewind,
    requestSonar,
    display,
    progress,
    windupProgress,
    rewindProgress,
    drainEvents,
    summary,
    debug: {
      spawnAsteroid(options) {
        if (session.phase === 'playing' || session.phase === 'paused') spawnDebugAsteroid(sim, options);
      },
      spawnProjectile(options) {
        if (session.phase === 'playing' || session.phase === 'paused') spawnDebugProjectile(sim, options);
      },
      grantCharge() {
        ledger.charges = Math.min(config.maxCharges, ledger.charges + 1);
        ledger.log.push({ type: 'carga-debug', time: sim.time, charges: ledger.charges });
      }
    }
  };

  function emit(type, data = {}) {
    pending.push({ ...data, type });
  }

  function start() {
    sim = createSimState(course, config);
    ledger = createLedger(config);
    ctx.collected = ledger.collected;
    history.capacity = historyCapacity(config);
    history.clear();
    history.push(snapshotSim(sim));
    session.accumulator = 0;
    session.impact = null;
    session.rewind = null;
    session.outcome = null;
    session.resumeAt = -Infinity;
    session.stats = { hits: 0, rewinds: 0, denied: 0 };
    sonarQueued = false;
    session.phase = 'playing';
    emit('start', { charges: ledger.charges });
  }

  function pause() {
    if (session.phase !== 'playing') return false;
    session.phase = 'paused';
    session.accumulator = 0;
    emit('pause');
    return true;
  }

  function resume() {
    if (session.phase !== 'paused') return false;
    session.phase = 'playing';
    session.accumulator = 0;
    emit('resume');
    return true;
  }

  function togglePause() {
    return session.phase === 'paused' ? resume() : pause();
  }

  /** `input` pode ser um objeto {x, y} ou uma função chamada a cada passo com o estado atual. */
  function frame(realSeconds, input = ZERO_INPUT) {
    const dt = Math.min(Math.max(Number(realSeconds) || 0, 0), MAX_FRAME_SECONDS);
    session.realTime += dt;
    history.capacity = historyCapacity(config);
    if (session.phase === 'playing') advance(dt, input);
    else if (session.phase === 'impact') waitForRewind(dt);
    else if (session.phase === 'winding') playWindup(dt);
    else if (session.phase === 'rewinding') playRewind(dt);
  }

  function advance(dt, input) {
    session.accumulator += dt;
    let steps = 0;
    while (session.accumulator + EPSILON >= SIM_STEP_SECONDS && steps < MAX_STEPS_PER_FRAME) {
      session.accumulator -= SIM_STEP_SECONDS;
      steps += 1;
      let intent = (typeof input === 'function' ? input(sim) : input) || ZERO_INPUT;
      if (sonarQueued) {
        intent = { ...intent, sonar: true };
        sonarQueued = false;
      }
      stepEvents.length = 0;
      stepSimulation(sim, intent, SIM_STEP_SECONDS, ctx);
      let hit = null;
      for (const event of stepEvents) {
        if (event.type === 'heart') takeHeart(event.id);
        else if (event.type === 'hit') hit = event;
        else if (event.type !== 'finish') emit(event.type, event);
      }
      if (hit) {
        takeHit(hit);
        if (session.phase !== 'playing') break;
      }
      if (sim.tick % HISTORY_STRIDE === 0) history.push(snapshotSim(sim));
      if (sim.finished) {
        finish();
        break;
      }
    }
    if (session.phase !== 'playing') session.accumulator = 0;
    else if (steps >= MAX_STEPS_PER_FRAME) session.accumulator = Math.min(session.accumulator, SIM_STEP_SECONDS);
  }

  function takeHeart(id) {
    const result = collectHeart(ledger, id, config, sim.time);
    if (result === 'coletado') {
      emit('heart', { id, charges: ledger.charges });
    } else if (result === 'cheio' && !ledger.fullNoticeSent.has(id)) {
      ledger.fullNoticeSent.add(id);
      emit('heart-full', { id, charges: ledger.charges });
    }
  }

  function takeHit(hit) {
    session.stats.hits += 1;
    sim.ship.hp = Math.max(0, sim.ship.hp - 1);
    if (sim.ship.hp > 0) {
      sim.ship.invuln = config.protectionSeconds;
      emit('hit', { cause: hit.cause, id: hit.id, survived: true, hp: sim.ship.hp, charges: ledger.charges });
      return;
    }
    history.push(snapshotSim(sim));
    const canRewind = ledger.charges > 0;
    session.impact = {
      tick: sim.tick,
      time: sim.time,
      cause: hit.cause,
      sourceId: hit.id,
      canRewind,
      window: config.recoveryWindowSeconds,
      remaining: config.recoveryWindowSeconds,
      elapsed: 0
    };
    session.phase = 'impact';
    emit('hit', { cause: hit.cause, id: hit.id, survived: false, canRewind, charges: ledger.charges });
  }

  function waitForRewind(dt) {
    const impact = session.impact;
    impact.elapsed += dt;
    if (!impact.canRewind) {
      impact.remaining = 0;
      if (impact.elapsed >= config.impactBeatSeconds) gameOver('sem-carga');
      return;
    }
    impact.remaining = Math.max(0, impact.window - impact.elapsed);
    if (impact.remaining <= 0) gameOver('janela-expirou');
  }

  /** O pulso sai no próximo passo da simulação, se a recarga tiver terminado. */
  function requestSonar(source = 'tecla') {
    if (session.phase !== 'playing') return false;
    if (sim.ship.sonar > 0) {
      emit('sonar-wait', { source, remaining: sim.ship.sonar });
      return false;
    }
    sonarQueued = true;
    return true;
  }

  function requestRewind(source = 'knob') {
    if (session.phase === 'winding' || session.phase === 'rewinding') return deny(source, 'em-andamento');
    if (session.phase !== 'impact') return deny(source, 'sem-impacto');
    const impact = session.impact;
    if (!impact.canRewind || ledger.charges <= 0) return deny(source, 'sem-carga');
    if (impact.remaining <= 0) return deny(source, 'janela-expirou');
    const toIndex = findRewindTarget(history, impact.time, {
      backSeconds: config.rewindBackSeconds,
      minBackSeconds: config.minRewindBackSeconds,
      isSafe: (snapshot) => isSafeState(snapshot, ctx)
    });
    const target = history.items[toIndex];
    const charge = consumeCharge(ledger, {
      source,
      cause: impact.cause,
      impactTime: impact.time,
      targetTime: target.time
    });
    session.rewind = {
      fromIndex: history.length - 1,
      toIndex,
      fromTime: impact.time,
      toTime: target.time,
      windup: Math.max(0, config.rewindWindupSeconds),
      wound: 0,
      elapsed: 0,
      duration: Math.max(0.2, config.rewindPlaybackSeconds),
      source,
      charge
    };
    session.stats.rewinds += 1;
    session.phase = 'winding';
    emit('rewind-windup', { source, duration: session.rewind.windup, charges: ledger.charges });
    if (session.rewind.windup <= 0) startPlayback(0);
    return true;
  }

  function playWindup(dt) {
    const rewind = session.rewind;
    rewind.wound += dt;
    if (rewind.wound + EPSILON >= rewind.windup) startPlayback(Math.max(0, rewind.wound - rewind.windup));
  }

  function startPlayback(carry) {
    const rewind = session.rewind;
    rewind.wound = rewind.windup;
    rewind.elapsed = carry;
    session.phase = 'rewinding';
    emit('rewind-start', {
      source: rewind.source,
      fromTime: rewind.fromTime,
      toTime: rewind.toTime,
      duration: rewind.duration,
      charges: ledger.charges
    });
  }

  function deny(source, reason) {
    session.stats.denied += 1;
    emit('rewind-denied', { source, reason, charges: ledger.charges });
    return false;
  }

  function playRewind(dt) {
    session.rewind.elapsed += dt;
    if (session.rewind.elapsed + EPSILON >= session.rewind.duration) completeRewind();
  }

  function completeRewind() {
    const rewind = session.rewind;
    restoreSim(sim, history.items[rewind.toIndex]);
    history.truncate(rewind.toIndex);
    sim.ship.hp = config.lives;
    sim.ship.invuln = config.protectionSeconds;
    session.accumulator = 0;
    session.rewind = null;
    session.impact = null;
    session.resumeAt = session.realTime;
    session.phase = 'playing';
    emit('rewind-end', { source: rewind.source, time: sim.time, charges: ledger.charges });
  }

  function gameOver(reason) {
    session.phase = 'gameover';
    session.outcome = { kind: 'gameover', reason, time: sim.time, progress: progress() };
    emit('gameover', { reason });
  }

  function finish() {
    session.phase = 'victory';
    session.outcome = {
      kind: 'victory',
      time: sim.time,
      hearts: ledger.collected.size,
      rewinds: ledger.consumed.length,
      charges: ledger.charges
    };
    emit('victory', session.outcome);
  }

  function windupProgress() {
    const rewind = session.rewind;
    if (!rewind) return 0;
    return rewind.windup > 0 ? Math.min(1, rewind.wound / rewind.windup) : 1;
  }

  function rewindProgress() {
    if (!session.rewind) return 0;
    return Math.min(1, session.rewind.elapsed / session.rewind.duration);
  }

  /** Estado a desenhar. Durante o rewind, interpola o histórico do impacto até o alvo. */
  function display() {
    if (session.phase !== 'rewinding') return sim;
    const rewind = session.rewind;
    const position = rewind.fromIndex + (rewind.toIndex - rewind.fromIndex) * smoothstep(rewindProgress());
    const low = Math.max(rewind.toIndex, Math.floor(position));
    const high = Math.min(low + 1, rewind.fromIndex);
    const t = position - low;
    const a = history.items[low];
    const b = history.items[high];
    const near = t < 0.5 ? a : b;
    blended.tick = near.tick;
    blended.time = lerp(a.time, b.time, t);
    blended.scroll = lerp(a.scroll, b.scroll, t);
    for (const key of Object.keys(a.ship)) {
      const from = a.ship[key];
      blended.ship[key] = typeof from === 'number' ? lerp(from, b.ship[key], t) : near.ship[key];
    }
    blended.asteroids = near.asteroids;
    blended.projectiles = near.projectiles;
    blended.sonars = near.sonars;
    blended.emitters = near.emitters;
    blended.eventCursor = near.eventCursor;
    blended.finished = near.finished;
    return blended;
  }

  function progress(state = sim) {
    const total = course.finishX - startX;
    return Math.min(1, Math.max(0, (shipX(state) - startX) / total));
  }

  function drainEvents() {
    return pending.splice(0, pending.length);
  }

  function summary() {
    const ids = [sim.asteroids, sim.projectiles, sim.sonars].flatMap((list) => list.map((item) => item.id));
    return {
      phase: session.phase,
      tick: sim.tick,
      time: Number(sim.time.toFixed(3)),
      scroll: Number(sim.scroll.toFixed(3)),
      shipX: Number(shipX(sim).toFixed(3)),
      hp: sim.ship.hp,
      invuln: Number(sim.ship.invuln.toFixed(3)),
      charges: ledger.charges,
      collected: [...ledger.collected.keys()],
      consumed: ledger.consumed.length,
      asteroids: sim.asteroids.length,
      projectiles: sim.projectiles.length,
      sonars: sim.sonars.length,
      sonarCooldown: Number(sim.ship.sonar.toFixed(3)),
      boost: Number(sim.ship.boost.toFixed(3)),
      uniqueIds: new Set(ids).size === ids.length,
      history: {
        length: history.length,
        seconds: history.length ? Number((history.last().time - history.items[0].time).toFixed(3)) : 0
      },
      impact: session.impact && { ...session.impact },
      rewind: session.rewind && { ...session.rewind, charge: undefined },
      progress: Number(progress().toFixed(4)),
      stats: { ...session.stats }
    };
  }

  return session;
}
