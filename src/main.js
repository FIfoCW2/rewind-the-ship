import * as THREE from 'three';
import './style.css';
import { createRewindCinematic } from './rewindCinematic.js';
import { createWorld, resolveLevel, LEVELS } from './worlds.js';
import { assembleScenario } from './assembleScene.js';
import { createCameraRig } from './cameraRig.js';
import { createGameConfig } from './config.js';
import { SHIP_ARM_X } from './coordinates.js';
import { createAudio } from './fx/audio.js';
import { createVhs } from './fx/vhs.js';
import { createAutopilot } from './game/autopilot.js';
import { shipShapes } from './game/collision.js';
import { createCourse, spaceLayout } from './game/course.js';
import { createGameplayView } from './game/gameplayView.js';
import { createSession } from './game/session.js';
import { FLAP_RATE, shipX, shipY } from './game/simulation.js';
import { createLighting } from './lighting.js';
import { loadScenario } from './loadAssets.js';
import { applyAmberLight } from './materials.js';
import { createPilotInput, isTyping } from './pilot.js';
import { electricalFactor } from './preview.js';
import { loadShip } from './ship.js';
import { applyGamePose, applyPreviewPose, createShipFx } from './shipPose.js';
import { createHud } from './ui/hud.js';
import { createKnob } from './ui/knob.js';
import { createScreenPress } from './ui/screenPress.js';
import { createTouchPad } from './ui/touchPad.js';
import { createState, createUi } from './ui.js';

const params = new URLSearchParams(location.search);
const shot = params.has('shot');
const level = resolveLevel(params.get('level'));
document.title = `Rewind the Ship · ${level.name}`;
const quality = ['low', 'balanced', 'cinematic'].includes(params.get('quality')) ? params.get('quality') : 'balanced';
const qualitySettings = { low: { width: 960, shadow: 512 }, balanced: { width: 1440, shadow: 1024 }, cinematic: { width: 1920, shadow: 2048 } }[quality];
document.documentElement.dataset.quality = quality;
const fpsCap = Math.max(0, Number(params.get('fps')) || 0);
const BOOST_FOV_WIDEN = 0.05;
const errors = [];

window.addEventListener('error', (event) => {
  errors.push(event.message || String(event.error));
});
window.addEventListener('unhandledrejection', (event) => {
  errors.push(String(event.reason?.message || event.reason));
});

const boot = document.getElementById('boot');
const bar = document.getElementById('bar');
const bootText = document.getElementById('boot-text');
const bootError = document.getElementById('boot-error');

function report(message, ratio = 0) {
  bootText.textContent = message;
  bar.style.width = `${Math.round(ratio * 100)}%`;
}

function fail(error) {
  const message = error?.message || String(error);
  errors.push(message);
  boot.hidden = false;
  boot.style.display = '';
  bootError.hidden = false;
  bootError.textContent = message;
  bootText.textContent = 'O protótipo parou neste carregamento.';
}

const state = createState();
const config = createGameConfig();
state.effectsReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (shot) {
  state.mode = 'preview';
  state.paused = true;
  document.body.classList.add('shot');
}

const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: shot });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping ?? THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x070814, 1);
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color().setRGB(0.012, 0.014, 0.04);
scene.fog = null;

const { camera, update: updateCamera } = createCameraRig();
const cinematic = createRewindCinematic(stage, camera);
const lights = createLighting(scene, level);
lights.sun.shadow.mapSize.setScalar(qualitySettings.shadow);
const pilotInput = createPilotInput();
const audio = createAudio();
const vhs = createVhs(renderer, scene, camera, quality);
const debugShapes = {};
const idle = { time: 0, scroll: 0, ship: {}, asteroids: [], projectiles: [], sonars: [], emitters: [] };
const cue = { windup: null, rewind: null, ringGlow: 0, shakeX: 0, shakeY: 0, shakePitch: 0 };
const feel = { shake: 0, afterGlow: 0, titleTime: 0, lastTick: -1, speed: 0, boostHeld: false };

let ship;
let shipFx;
let scenario;
let ui;
let hud;
let knob;
let session;
let view;
let course;
let environment;
const statsOutput = params.has('stats') ? document.createElement('output') : null;
if (statsOutput) { statsOutput.className = 'render-stats'; statsOutput.setAttribute('aria-label', 'Desempenho'); stage.append(statsOutput); }
let statsFrames = 0, statsSeconds = 0;
let autopilot = null;

function resize() {
  const width = Math.max(1, stage.clientWidth);
  const height = Math.max(1, stage.clientHeight);
  const ratio = shot ? 1 : Math.min(window.devicePixelRatio || 1, qualitySettings.width / width, 1.5);
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height, false);
  vhs.setSize(width, height, ratio);
}

function startRun() {
  audio.unlock();
  if (state.mode !== 'game') actions.setMode('game');
  shipFx.flipDegrees = 0;
  feel.shake = 0;
  feel.afterGlow = 0;
  pilotInput.clear();
  session.start();
}

const actions = {
  start: startRun,
  selectLevel(id, play = false) {
    const url = new URL(location.href);
    url.searchParams.set('level', id);
    if (play) url.searchParams.set('play', '1'); else url.searchParams.delete('play');
    location.assign(url);
  },
  nextLevel() {
    const next = LEVELS[level.number];
    if (next) actions.selectLevel(next.id, true);
  },
  menu() { actions.selectLevel(level.id); },
  restart: startRun,
  spin() { if (session.phase === 'playing') pilotInput.spin(); },
  togglePause() {
    if (state.mode === 'preview') {
      state.paused = !state.paused;
      return;
    }
    session.togglePause();
  },
  resume() {
    session.resume();
  },
  rewind(source) {
    if (state.mode !== 'game') return false;
    audio.unlock();
    return session.requestRewind(source);
  },
  sonar(source) {
    if (state.mode !== 'game') return false;
    audio.unlock();
    return session.requestSonar(source);
  },
  setMode(mode) {
    if (mode === state.mode) return;
    if (mode === 'preview') {
      session.pause();
      shipFx.setRingGlow(0);
      shipFx.setHourglassGlow(0);
    }
    state.mode = mode;
    document.body.classList.toggle('preview-mode', mode === 'preview');
  },
  toggleColliders() {
    state.showColliders = !state.showColliders;
    if (scenario) scenario.colliders.visible = state.showColliders;
  },
  setReducedEffects(value) {
    state.effectsReduced = Boolean(value);
  },
  toggleSound() {
    return audio.setMuted(!audio.muted);
  },
  debugAsteroid() {
    session.debug.spawnAsteroid({ dx: 14 });
  },
  debugProjectile() {
    session.debug.spawnProjectile({ dx: 12 });
  },
  debugCharge() {
    session.debug.grantCharge();
  }
};

window.addEventListener('keydown', (event) => {
  if (isTyping(event) || event.repeat || !session) return;
  const phase = session.phase;
  switch (event.code) {
    case 'KeyP':
    case 'Escape':
      if (state.mode === 'game' && (phase === 'playing' || phase === 'paused')) actions.togglePause();
      else if (state.mode === 'preview') actions.togglePause();
      break;
    case 'Enter':
    case 'Space':
      if (state.mode !== 'game') break;
      if (phase === 'title' || phase === 'gameover' || phase === 'victory') {
        event.preventDefault();
        startRun();
      } else if (phase === 'paused') {
        event.preventDefault();
        session.resume();
      } else if (phase === 'playing' && event.code === 'Space') {
        event.preventDefault();
        // Um botão do HUD focado receberia o clique do Espaço ao soltar a tecla.
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
        actions.sonar('tecla');
      }
      break;
    case 'KeyR':
      event.preventDefault();
      actions.rewind('tecla');
      break;
    case 'KeyV':
      actions.setMode(state.mode === 'preview' ? 'game' : 'preview');
      break;
    case 'KeyB':
      actions.toggleColliders();
      break;
    case 'KeyH':
      ui.toggle();
      break;
    case 'KeyM':
      hud.setSound(actions.toggleSound());
      break;
    default:
      break;
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && session?.phase === 'playing') session.pause();
});

createScreenPress(renderer.domElement, {
  enabled: () => Boolean(session) && state.mode === 'game' && session.phase === 'playing',
  holdSeconds: () => config.boostHoldSeconds,
  onTap: (source) => actions.sonar(source),
  onHold: (on) => pilotInput.setBoost(on)
});

function idleDisplay(t) {
  const base = session.sim;
  idle.time = t;
  idle.scroll = 0;
  Object.assign(idle.ship, base.ship, { flap: t * FLAP_RATE * 1.08, pulley: t * 1.08 });
  idle.emitters = base.emitters;
  return idle;
}

const eventLog = [];

function handleEvents(display) {
  for (const event of session.drainEvents()) {
    eventLog.push({ ...event, at: Number(session.realTime.toFixed(3)), t: Number(session.sim.time.toFixed(3)) });
    if (eventLog.length > 300) eventLog.shift();
    switch (event.type) {
      case 'heart':
        view.heartBurst(event.id);
        audio.heart();
        break;
      case 'hit':
        view.impactBurst(shipX(display) + 4, shipY(display));
        feel.shake = state.effectsReduced ? 0.25 : 1;
        audio.hit();
        break;
      case 'rewind-windup':
        knob.fired();
        audio.windup(event.duration);
        break;
      case 'rewind-start':
        shipFx.flipDegrees += 180;
        vhs.trigger();
        audio.rewind(event.duration);
        break;
      case 'rewind-end':
        feel.afterGlow = 1;
        vhs.release();
        audio.play();
        break;
      case 'sonar':
        audio.sonar();
        break;
      case 'rock':
        view.rockBurst(event);
        feel.shake = Math.max(feel.shake, state.effectsReduced ? 0.08 : 0.22);
        audio.rock();
        break;
      case 'rewind-denied':
        if (event.reason === 'sem-carga' || event.reason === 'sem-impacto') {
          knob.denied();
          audio.denied();
        }
        break;
      case 'gameover':
        audio.gameOver();
        break;
      case 'victory':
        audio.victory();
        break;
      case 'shot':
        audio.shot();
        break;
      default:
        break;
    }
    hud.onEvent(event, session);
  }
}

function runGame(realSeconds) {
  config.tempestade = state.tempestade;
  let display;
  if (session.phase === 'title') {
    feel.titleTime += realSeconds;
    display = idleDisplay(feel.titleTime);
  } else {
    session.frame(realSeconds, autopilot ? (sim) => autopilot(sim, session.ledger.collected) : () => pilotInput.intent());
    display = session.display();
  }
  handleEvents(display);

  const phase = session.phase;
  const winding = phase === 'winding';
  const rewinding = phase === 'rewinding';
  const impact = session.impact;
  const boostHeld = phase === 'playing' && pilotInput.boosting;
  if (boostHeld !== feel.boostHeld) {
    if (phase === 'playing') audio.boost(boostHeld);
    feel.boostHeld = boostHeld;
  }
  const speedGoal = phase === 'playing' ? display.ship.boost : 0;
  feel.speed += (speedGoal - feel.speed) * (1 - Math.exp(-realSeconds * 10));
  if (Math.abs(speedGoal - feel.speed) < 1e-3) feel.speed = speedGoal;
  feel.shake *= Math.exp(-realSeconds * 5);
  feel.afterGlow *= Math.exp(-realSeconds * 2.6);
  const shake = feel.shake;
  cue.shakeX = shake * 0.22 * Math.sin(session.realTime * 53);
  cue.shakeY = shake * 0.18 * Math.sin(session.realTime * 41 + 1.3);
  cue.shakePitch = shake * 6 * Math.sin(session.realTime * 37);
  cue.windup = winding ? session.windupProgress() : null;
  cue.rewind = rewinding ? session.rewindProgress() : null;
  if (rewinding) cue.ringGlow = 1.25 - 0.45 * cue.rewind;
  else if (winding) cue.ringGlow = 0.6 + 0.65 * cue.windup;
  else if (phase === 'impact' && impact.canRewind) cue.ringGlow = 0.55 + 0.45 * Math.sin(session.realTime * 11);
  else cue.ringGlow = Math.max(feel.afterGlow * 0.8, 0.07 * session.ledger.charges);
  vhs.setBaseline((phase === 'impact' && impact.canRewind) || winding ? 0.12 : 0);

  applyGamePose(ship, shipFx, display, state, cue);
  const shapes = state.showColliders
    ? shipShapes(shipX(display), shipY(display), display.ship.pitch, 1, debugShapes)
    : null;
  view.sync(display, { collected: session.ledger.collected, showColliders: state.showColliders, shapes });
  view.update(realSeconds, { speed: feel.speed, scroll: display.scroll, reduced: state.effectsReduced });

  for (const item of scenario.electrical) {
    item.object.scale.z = item.baseZ * electricalFactor(display.time, item.phase, state.tempestade);
  }
  updateCamera(display.scroll, 1 + (state.effectsReduced ? 0 : BOOST_FOV_WIDEN) * feel.speed);
  camera.position.x += cue.shakeX * 0.6;
  camera.position.y += cue.shakeY * 0.6;
  lights.update(display.scroll, state.luzAmbar, ship.model.position);
  cinematic.update({ phase, progress: winding ? cue.windup : rewinding ? cue.rewind : 0, ship, reduced: state.effectsReduced });

  if (phase === 'impact' && impact.canRewind) {
    const second = Math.ceil(impact.remaining * 2);
    if (second !== feel.lastTick) {
      feel.lastTick = second;
      audio.tick(impact.remaining / impact.window);
    }
  } else {
    feel.lastTick = -1;
  }

  knob.setMode(
    {
      ready: phase === 'impact' && impact.canRewind,
      rewinding: winding || rewinding,
      charges: session.ledger.charges,
      playing: phase === 'playing' || phase === 'impact' || winding || rewinding
    },
    config.maxCharges
  );
  hud.update(session, display, { rewindProgress: cue.rewind, boosting: phase === 'playing' && display.ship.boost > 0.3 });
}

function runPreview(realSeconds) {
  if (!state.paused) state.time += realSeconds;
  applyPreviewPose(ship, state);
  for (const item of scenario.electrical) {
    item.object.scale.z = item.baseZ * electricalFactor(state.time, item.phase, state.tempestade);
  }
  const travel = ship.model.position.x - SHIP_ARM_X;
  updateCamera(travel);
  lights.update(travel, state.luzAmbar);
  cinematic.update({ phase: 'preview', progress: 0, ship, reduced: state.effectsReduced });
  knob.setMode({ ready: false, rewinding: false, charges: 0, playing: false }, config.maxCharges);
  hud.update(session, null, { rewindProgress: null });
}

async function start() {
  report('Lendo layout e catálogo…', 0.04);
  const loaded = await loadScenario((message, ratio) => report(message, 0.08 + ratio * 0.7));
  report(`Construindo ${level.name}…`, 0.82);
  scenario = assembleScenario(spaceLayout(loaded.layout), loaded.templates, loaded.materials, { hazardsOnly: true });
  scene.add(scenario.world);
  environment = createWorld(scene, level, quality);
  report('Articulando a nave…', 0.9);
  ship = await loadShip();
  scene.add(ship.model);
  shipFx = createShipFx(ship);

  course = createCourse(loaded.layout, level.number - 1);
  session = createSession({ course, config });
  view = createGameplayView({ scene, course, config });
  view.root.visible = state.mode === 'game';

  ui = createUi(state, config, actions);
  ui.bind(session);
  knob = createKnob(stage, {
    thresholdDegrees: () => config.knobThresholdDegrees,
    onRewind: () => actions.rewind('knob'),
    onTick: () => audio.knobTick()
  });
  createTouchPad(stage, pilotInput);
  hud = createHud(stage, { config, state, actions, course, level, levels: LEVELS });
  hud.setSound(!audio.muted);
  if (shot) hud.hideAll();

  resize();
  window.addEventListener('resize', resize);

  if (shot) runPreview(0);
  else runGame(0);
  applyAmberLight(state.luzAmbar);
  renderer.compile(scene, camera);
  renderer.render(scene, camera);

  const counts = countGeometry(scene);
  window.__ndv = {
    controls: ship.controls,
    ready: true,
    state,
    errors,
    level: level.name,
    assets: loaded.templates.size,
    instances: scenario.instanceCount,
    electrical: scenario.electrical.length,
    colliders: scenario.colliders.children.length,
    shipParts: ship.metadata.parts.map((part) => part.name),
    triangles: counts.triangles,
    meshes: counts.meshes,
    cameraFov: camera.fov,
    exposure: renderer.toneMappingExposure,
    toneMapping: renderer.toneMapping
  };
  window.__rts = {
    ready: true,
    errors,
    config,
    course,
    get session() {
      return session;
    },
    summary: () => session.summary(),
    view: () => view.counts(),
    ship: () => ({ x: ship.model.position.x, y: ship.model.position.y, visible: ship.model.visible }),
    start: startRun,
  selectLevel(id, play = false) {
    const url = new URL(location.href);
    url.searchParams.set('level', id);
    if (play) url.searchParams.set('play', '1'); else url.searchParams.delete('play');
    location.assign(url);
  },
  nextLevel() {
    const next = LEVELS[level.number];
    if (next) actions.selectLevel(next.id, true);
  },
  menu() { actions.selectLevel(level.id); },
    rewind: (source = 'teste') => actions.rewind(source),
    sonar: (source = 'teste') => actions.sonar(source),
    input: () => pilotInput.intent(),
    knobSteps: (steps) => knob.steps(steps),
    pause: () => session.pause(),
    resume: () => session.resume(),
    setMode: (mode) => actions.setMode(mode),
    spawnAsteroid: (options) => session.debug.spawnAsteroid(options),
    spawnProjectile: (options) => session.debug.spawnProjectile(options),
    grantCharge: () => session.debug.grantCharge(),
    autopilot(on = true) {
      autopilot = on ? createAutopilot(course, config) : null;
      return Boolean(autopilot);
    },
    knob: () => knob.stats(),
    events: () => eventLog.filter((event) => event.type !== 'shot'),
    vhs: () => vhs.amount,
    audio: () => audio.stats()
  };

  boot.hidden = true;
  boot.style.display = 'none';

  let last = performance.now();
  let carry = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    let dt = Math.max(0, (now - last) / 1000);
    last = now;
    if (fpsCap > 0) {
      carry += dt;
      if (carry + 0.002 < 1 / fpsCap) return;
      dt = carry;
      carry = 0;
    }
    frame(Math.min(dt, 0.25));
  }

  function frame(dt) {
    view.root.visible = state.mode === 'game';
    if (state.mode === 'preview') runPreview(dt);
    else runGame(dt);
    environment.update(state.mode === 'preview' ? state.time : session.display().time, state.mode === 'preview' ? ship.model.position.x - SHIP_ARM_X : session.display().scroll, state.effectsReduced);
    applyAmberLight(state.luzAmbar);
    renderer.info.reset();
    vhs.render(dt, { reduced: state.effectsReduced });
    statsFrames++; statsSeconds += dt;
    if (statsOutput && statsSeconds >= 1) {
      statsOutput.textContent = `${level.name} · ${Math.round(statsFrames / statsSeconds)} fps · ${renderer.info.render.calls} draws · ${renderer.info.render.triangles.toLocaleString('pt-BR')} tri · ${renderer.domElement.width}×${renderer.domElement.height} · ${quality}`;
      statsFrames = 0; statsSeconds = 0;
    }
    ui.paint();
    window.__ndv.ship = { x: ship.model.position.x, y: ship.model.position.y, z: ship.model.position.z };
    window.__ndv.cameraFov = camera.fov;
    window.__ndv.time = state.mode === 'preview' ? state.time : session.sim.time;
    window.__ndv.paused = state.mode === 'preview' ? state.paused : session.phase !== 'playing';
    window.__ndv.mode = state.mode;
    window.__ndv.render = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, quality, width: renderer.domElement.width, height: renderer.domElement.height };
  }

  if (params.get('play') === '1' && !shot) startRun();
  requestAnimationFrame(loop);
}

function countGeometry(root) {
  let triangles = 0;
  let meshes = 0;
  root.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;
    meshes += 1;
    const index = node.geometry.index;
    const positions = node.geometry.getAttribute('position');
    triangles += (index ? index.count : positions.count) / 3;
  });
  return { triangles, meshes };
}

start().catch(fail);
