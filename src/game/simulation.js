import { SHIP_ARM_X, SHIP_BASE_Y } from '../coordinates.js';
import { bobAt, electricalFactor } from '../preview.js';
import { boxHitsShip, circleHitsShip, shipShapes } from './collision.js';
import {
  ASTEROID_HIT_SCALE,
  EMITTER_RADIUS,
  FLIGHT_LIMITS,
  HEART_RADIUS,
  PROJECTILE_RADIUS,
  SPAWN_AHEAD, SPACING
} from './course.js';
import { nextRandom, randomBetween } from './rng.js';

/** Fase das asas em rad/s: 10× a taxa da prévia Blender (0,38 rad por quadro, a 24 quadros/s). */
export const FLAP_RATE = 10 * 0.38 * 24;

/** Ecos que seguem a frente do sonar e a distância entre eles, em metros. Só a frente explode pedras. */
export const SONAR_ECHOES = 2;
export const SONAR_ECHO_GAP = 1.4;

/** Aceleração ao segurar: entra rápido e sai mais devagar, em 1/s. */
const BOOST_RISE = 5;
const BOOST_FALL = 3;

const GAME_MOTION = Object.freeze({ animar: 1 });
const ZERO_INPUT = Object.freeze({ x: 0, y: 0 });
/** Meia largura útil do quadro no plano de voo: o emissor só dispara quando aparece na tela. */
const EMITTER_VIEW_HALF = 31;
const SAFE_PADDING = 0.6;
const SAFE_INFLATE = 1.35;

const hitShapes = {};
const safeShapes = {};
const sonarShapes = {};

export function createSimState(course, config) {
  return {
    tick: 0,
    time: 0,
    scroll: 0,
    ship: {
      ox: 0,
      oy: 0,
      vx: 0,
      vy: 0,
      ix: 0,
      iy: 0,
      pitch: 0,
      roll: 0,
      yaw: 0,
      spinAngle: 0,
      spinTime: 0,
      spinTurns: 0,
      spinActive: false,
      spinHeld: false,
      spinCooldown: 0,
      power: 0.65,
      flap: 0,
      pulley: 0,
      sway: 0,
      hp: config.lives,
      invuln: 0,
      sonar: 0,
      boost: 0
    },
    asteroids: [],
    projectiles: [],
    sonars: [],
    emitters: course.emitters.map((emitter) => ({
      id: emitter.id,
      cooldown: emitter.firstDelay,
      shots: 0,
      armed: false
    })),
    eventCursor: 0,
    rng: course.seed >>> 0,
    nextId: 1,
    finished: false
  };
}

export function shipX(state) {
  return SHIP_ARM_X + state.scroll + state.ship.ox;
}

export function shipY(state) {
  return SHIP_BASE_Y + state.ship.oy + bobAt(state.time, GAME_MOTION);
}

/** Arco temporizado: perigoso na metade alta do pulso elétrico da prévia. */
export function arcActive(time, phase, tempestade) {
  if (tempestade <= 0.05) return false;
  return electricalFactor(time, phase, tempestade) >= 0.1 + tempestade * 0.65;
}

export function snapshotSim(state) {
  return {
    tick: state.tick,
    time: state.time,
    scroll: state.scroll,
    ship: { ...state.ship },
    asteroids: state.asteroids.map((asteroid) => ({ ...asteroid })),
    projectiles: state.projectiles.map((projectile) => ({ ...projectile })),
    sonars: state.sonars.map((pulse) => ({ ...pulse })),
    emitters: state.emitters.map((emitter) => ({ ...emitter })),
    eventCursor: state.eventCursor,
    rng: state.rng,
    nextId: state.nextId,
    finished: state.finished
  };
}

export function restoreSim(state, snapshot) {
  Object.assign(state, snapshotSim(snapshot));
}

export function stepSimulation(state, input, dt, ctx) {
  const { course, config, collected, events } = ctx;
  const ship = state.ship;
  const intent = input || ZERO_INPUT;
  state.tick += 1;
  state.time += dt;
  const boostGoal = intent.boost ? 1 : 0;
  ship.boost += (boostGoal - ship.boost) * (1 - Math.exp(-dt * (boostGoal > ship.boost ? BOOST_RISE : BOOST_FALL)));
  if (Math.abs(boostGoal - ship.boost) < 1e-4) ship.boost = boostGoal;
  state.scroll += config.scrollSpeed * (1 + (config.boostMultiplier - 1) * ship.boost) * dt;

  const follow = 1 - Math.exp(-dt * 27);
  ship.vx += (intent.x * config.pilotSpeed - ship.vx) * follow;
  ship.vy += (intent.y * config.pilotSpeed - ship.vy) * follow;
  ship.ox += ship.vx * dt;
  ship.oy += ship.vy * dt;
  if (ship.ox < FLIGHT_LIMITS.minOffsetX) {
    ship.ox = FLIGHT_LIMITS.minOffsetX;
    ship.vx = Math.max(0, ship.vx);
  } else if (ship.ox > FLIGHT_LIMITS.maxOffsetX) {
    ship.ox = FLIGHT_LIMITS.maxOffsetX;
    ship.vx = Math.min(0, ship.vx);
  }
  const minOy = FLIGHT_LIMITS.minY - SHIP_BASE_Y;
  const maxOy = FLIGHT_LIMITS.maxY - SHIP_BASE_Y;
  if (ship.oy < minOy) {
    ship.oy = minOy;
    ship.vy = Math.max(0, ship.vy);
  } else if (ship.oy > maxOy) {
    ship.oy = maxOy;
    ship.vy = Math.min(0, ship.vy);
  }
  const lean = 1 - Math.exp(-dt * 21);
  ship.ix += (intent.x - ship.ix) * lean;
  ship.iy += (intent.y - ship.iy) * lean;
  ship.pitch = ship.iy * 14;
  ship.roll += (-ship.iy * 22 + ship.ix * 8 - ship.roll) * (1 - Math.exp(-dt * 5));
  ship.yaw += (ship.ix * 5 - ship.yaw) * (1 - Math.exp(-dt * 5));
  ship.spinCooldown = Math.max(0, ship.spinCooldown - dt);
  const spinHeld = Boolean(intent.spin);
  if (spinHeld && !ship.spinHeld && !ship.spinActive && ship.spinCooldown <= 0) {
    ship.spinActive = true;
    ship.spinTime = 0;
    ship.spinCooldown = 1.3;
  }
  ship.spinHeld = spinHeld;
  if (ship.spinActive) {
    ship.spinTime = Math.min(.85, ship.spinTime + dt);
    const progress = ship.spinTime / .85;
    // Continuous angles avoid a 360→0 interpolation jump during rewind.
    ship.spinAngle = 360 * (ship.spinTurns + progress * progress * (3 - 2 * progress));
    if (progress >= 1) { ship.spinTurns++; ship.spinActive = false; }
  }
  ship.power = 0.65 + 0.6 * Math.max(0, ship.ix) - 0.3 * Math.max(0, -ship.ix) + 0.15 * Math.abs(ship.iy) + 0.5 * ship.boost;
  // Roldana na taxa da prévia (0,045 rad por quadro, a 24 quadros/s). Asas e roldana moduladas pelo propulsor.
  ship.flap += dt * FLAP_RATE * (0.85 + 0.35 * ship.power);
  ship.pulley += dt * 3.24 * (0.6 + 0.6 * ship.power);
  ship.sway += ((-ship.vy / config.pilotSpeed) * 12 - ship.sway) * lean;
  if (ship.invuln > 0) ship.invuln = Math.max(0, ship.invuln - dt);

  const px = shipX(state);
  const py = shipY(state);
  runEvents(state, ctx, py);
  moveEntities(state, dt);
  runSonar(state, intent, dt, ctx, px, py);
  runEmitters(state, dt, ctx, px, py);
  cullEntities(state);

  const shapes = shipShapes(px, py, ship.pitch, 1, hitShapes);
  for (const heart of course.hearts) {
    if (collected.has(heart.id)) continue;
    if (circleHitsShip(shapes, heart.x, heart.y, HEART_RADIUS)) events.push({ type: 'heart', id: heart.id });
  }
  if (ship.invuln <= 0) {
    const hit = findHit(state, shapes, course, config);
    if (hit) {
      events.push({ type: 'hit', ...hit });
      return;
    }
  }
  if (!state.finished && px >= course.finishX) {
    state.finished = true;
    events.push({ type: 'finish' });
  }
}

function runEvents(state, ctx, py) {
  const list = ctx.course.events;
  while (state.eventCursor < list.length && state.scroll >= list[state.eventCursor].at) {
    const event = list[state.eventCursor];
    state.eventCursor += 1;
    if (event.kind === 'asteroid') {
      spawnAsteroid(state, {
        x: state.scroll + SPAWN_AHEAD,
        y: event.aim ? Math.min(14.4, Math.max(3.6, py)) : randomBetween(state, 4, 14),
        radius: event.radius,
        speed: event.speed,
        drift: 0
      });
    } else if (event.kind === 'wave') {
      spawnWave(state, event.count);
    }
    if (event.tip) ctx.events.push({ type: 'tip', id: event.tip });
  }
}

function spawnWave(state, count) {
  const low = 3.8;
  const high = 14.2;
  const lane = (high - low) / count;
  const lanes = [];
  for (let i = 0; i < count; i++) lanes.push(low + lane * (i + 0.5));
  for (let i = lanes.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }
  for (let i = 0; i < count; i++) {
    spawnAsteroid(state, {
      x: state.scroll + SPAWN_AHEAD + SPACING * (i * 7 + randomBetween(state, 0, 2)),
      y: lanes[i] + randomBetween(state, -lane * 0.3, lane * 0.3),
      radius: randomBetween(state, 1, 1.7),
      speed: randomBetween(state, 2, 4.5),
      drift: randomBetween(state, -0.5, 0.5)
    });
  }
}

function spawnAsteroid(state, { x, y, radius, speed, drift }) {
  state.asteroids.push({
    id: state.nextId++,
    x,
    y,
    vx: -3 * speed,
    vy: 3 * drift,
    r: radius,
    rot: randomBetween(state, 0, Math.PI * 2),
    spin: randomBetween(state, -1.2, 1.2),
    variant: Math.floor(nextRandom(state) * 4)
  });
}

function moveEntities(state, dt) {
  for (const asteroid of state.asteroids) {
    asteroid.x += asteroid.vx * dt;
    asteroid.y += asteroid.vy * dt;
    asteroid.rot += asteroid.spin * dt;
  }
  for (const projectile of state.projectiles) {
    projectile.x += projectile.vx * dt;
    projectile.y += projectile.vy * dt;
    projectile.age += dt;
  }
}

/**
 * Sonar: um pulso sai do aro da nave na direção do bico e cresce em cone até o alcance.
 * Alcance, velocidade e abertura ficam gravados no pulso para o rewind reproduzir o mesmo pulso.
 */
function runSonar(state, intent, dt, ctx, px, py) {
  const { config, events } = ctx;
  const ship = state.ship;
  if (ship.sonar > 0) ship.sonar = Math.max(0, ship.sonar - dt);
  if (intent.sonar && ship.sonar <= 0) {
    const shapes = shipShapes(px, py, ship.pitch, 1, sonarShapes);
    const pulse = {
      id: state.nextId++,
      x: shapes.rx,
      y: shapes.ry,
      dir: (ship.pitch * Math.PI) / 180,
      cone: (config.sonarConeDegrees * Math.PI) / 180,
      speed: config.sonarSpeed,
      range: config.sonarRange,
      age: 0
    };
    state.sonars.push(pulse);
    ship.sonar = config.sonarCooldownSeconds;
    events.push({ type: 'sonar', id: pulse.id, x: pulse.x, y: pulse.y, dir: pulse.dir });
  }
  let write = 0;
  for (const pulse of state.sonars) {
    const inner = pulse.age * pulse.speed;
    pulse.age += dt;
    const outer = pulse.age * pulse.speed;
    if (inner < pulse.range) blastRocks(state, pulse, inner, Math.min(outer, pulse.range), events);
    if (outer < pulse.range + SONAR_ECHOES * SONAR_ECHO_GAP) state.sonars[write++] = pulse;
  }
  state.sonars.length = write;
}

function blastRocks(state, pulse, inner, outer, events) {
  let write = 0;
  for (const asteroid of state.asteroids) {
    if (!sonarTouches(pulse, inner, outer, asteroid)) {
      state.asteroids[write++] = asteroid;
      continue;
    }
    events.push({
      type: 'rock',
      id: asteroid.id,
      x: asteroid.x,
      y: asteroid.y,
      r: asteroid.r,
      vx: asteroid.vx,
      vy: asteroid.vy,
      variant: asteroid.variant
    });
  }
  state.asteroids.length = write;
}

/** A frente do pulso varreu o anel [inner, outer] neste passo; a pedra conta pela borda visível. */
function sonarTouches(pulse, inner, outer, asteroid) {
  const dx = asteroid.x - pulse.x;
  const dy = asteroid.y - pulse.y;
  const distance = Math.hypot(dx, dy);
  if (distance - asteroid.r > outer || distance + asteroid.r < inner) return false;
  let off = Math.abs(Math.atan2(dy, dx) - pulse.dir);
  if (off > Math.PI) off = 2 * Math.PI - off;
  const spread = distance > asteroid.r ? Math.asin(asteroid.r / distance) : Math.PI;
  return off <= pulse.cone + spread;
}

function runEmitters(state, dt, ctx, px, py) {
  const definitions = ctx.course.emitters;
  for (let i = 0; i < definitions.length; i++) {
    const definition = definitions[i];
    const emitter = state.emitters[i];
    const relative = definition.x - state.scroll;
    const armed = relative < EMITTER_VIEW_HALF && relative > -EMITTER_VIEW_HALF && definition.x > px + 6;
    if (armed && !emitter.armed) ctx.events.push({ type: 'emitter', id: definition.id });
    emitter.armed = armed;
    if (!armed) continue;
    emitter.cooldown -= dt;
    if (emitter.cooldown > 0) continue;
    emitter.cooldown += definition.interval;
    emitter.shots += 1;
    const originX = definition.x - 1.3;
    const originY = definition.y;
    const dx = px - originX;
    const dy = py - originY;
    const length = Math.hypot(dx, dy) || 1;
    state.projectiles.push({
      id: state.nextId++,
      x: originX,
      y: originY,
      vx: (dx / length) * definition.speed,
      vy: (dy / length) * definition.speed,
      age: 0,
      source: definition.id
    });
    ctx.events.push({ type: 'shot', id: definition.id });
  }
}

function cullEntities(state) {
  const left = state.scroll - 45;
  let write = 0;
  for (const asteroid of state.asteroids) {
    if (asteroid.x > left && asteroid.y > -8 && asteroid.y < 26) state.asteroids[write++] = asteroid;
  }
  state.asteroids.length = write;
  write = 0;
  const right = state.scroll + 46;
  for (const projectile of state.projectiles) {
    if (projectile.x > left && projectile.x < right && projectile.y > -4 && projectile.y < 26 && projectile.age < 7) {
      state.projectiles[write++] = projectile;
    }
  }
  state.projectiles.length = write;
}

function findHit(state, shapes, course, config) {
  for (const asteroid of state.asteroids) {
    if (circleHitsShip(shapes, asteroid.x, asteroid.y, asteroid.r * ASTEROID_HIT_SCALE)) {
      return { cause: 'asteroid', id: asteroid.id };
    }
  }
  for (const projectile of state.projectiles) {
    if (circleHitsShip(shapes, projectile.x, projectile.y, PROJECTILE_RADIUS)) {
      return { cause: 'projectile', id: projectile.id };
    }
  }
  for (const emitter of course.emitters) {
    if (circleHitsShip(shapes, emitter.x, emitter.y, EMITTER_RADIUS)) return { cause: 'emitter', id: emitter.id };
  }
  for (const hazard of course.hazards) {
    if (hazard.kind === 'arc' && !arcActive(state.time, hazard.phase, config.tempestade)) continue;
    if (boxHitsShip(shapes, hazard)) return { cause: hazard.kind, id: hazard.id };
  }
  return null;
}

/** Estado seguro: nenhuma sobreposição com perigos, com margem. Arcos contam mesmo apagados. */
export function isSafeState(snapshot, ctx) {
  const shapes = shipShapes(shipX(snapshot), shipY(snapshot), snapshot.ship.pitch, SAFE_INFLATE, safeShapes);
  for (const asteroid of snapshot.asteroids) {
    if (circleHitsShip(shapes, asteroid.x, asteroid.y, asteroid.r * ASTEROID_HIT_SCALE + SAFE_PADDING)) return false;
  }
  for (const projectile of snapshot.projectiles) {
    if (circleHitsShip(shapes, projectile.x, projectile.y, PROJECTILE_RADIUS + SAFE_PADDING)) return false;
  }
  for (const emitter of ctx.course.emitters) {
    if (circleHitsShip(shapes, emitter.x, emitter.y, EMITTER_RADIUS + SAFE_PADDING)) return false;
  }
  for (const hazard of ctx.course.hazards) {
    if (boxHitsShip(shapes, hazard)) return false;
  }
  return true;
}

export function spawnDebugAsteroid(state, { dx = 10, dy = 0, radius = 1.4, speed = 6 } = {}) {
  state.asteroids.push({
    id: state.nextId++,
    x: shipX(state) + 4.5 + dx,
    y: shipY(state) + dy,
    vx: -speed,
    vy: 0,
    r: radius,
    rot: 0,
    spin: 0.8,
    variant: 0,
    debug: true
  });
}

export function spawnDebugProjectile(state, { dx = 8, dy = 0, speed = 12 } = {}) {
  state.projectiles.push({
    id: state.nextId++,
    x: shipX(state) + 4.5 + dx,
    y: shipY(state) + dy,
    vx: -speed,
    vy: 0,
    age: 0,
    source: 'debug'
  });
}
