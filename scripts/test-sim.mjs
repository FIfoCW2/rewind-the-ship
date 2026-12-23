import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGameConfig, SIM_STEP_SECONDS } from '../src/config.js';
import { createAutopilot } from '../src/game/autopilot.js';
import { createCourse } from '../src/game/course.js';
import { createSession } from '../src/game/session.js';
import { isSafeState, restoreSim, snapshotSim } from '../src/game/simulation.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const layout = JSON.parse(fs.readFileSync(path.join(root, 'public/data/layout.json'), 'utf8'));
const results = [];

function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
}

function newGame(overrides = {}) {
  const course = createCourse(layout);
  const config = createGameConfig(overrides);
  const session = createSession({ course, config });
  session.start();
  return { course, config, session };
}

/** Avança em quadros de `fps` até `until` ou até o limite de segundos reais. */
function run(session, { fps = 60, seconds = 30, input = { x: 0, y: 0 }, until = () => false, onEvent } = {}) {
  const frames = Math.ceil(seconds * fps);
  for (let i = 0; i < frames; i++) {
    session.frame(1 / fps, input);
    for (const event of session.drainEvents()) onEvent?.(event);
    if (until(session)) return true;
  }
  return false;
}

const neutral = { x: 0, y: 0 };
/** Giro da ampulheta mais a reprodução do rewind, com folga. */
const rewindTime = (config) => config.rewindWindupSeconds + config.rewindPlaybackSeconds + 0.2;

// 1. Primeiro coração antes do primeiro perigo obrigatório e IDs estáveis.
{
  const { course } = newGame();
  const ids = course.hearts.map((heart) => heart.id);
  check('Corações com IDs estáveis e únicos', new Set(ids).size === ids.length && ids.every(Boolean), ids.join(', '));
  const firstHazard = course.events.find((event) => event.kind === 'asteroid' || event.kind === 'wave');
  const firstHeartScroll = course.hearts[0].x - 4.1 - -16;
  check('Primeiro coração antes do primeiro asteroide obrigatório', firstHeartScroll < firstHazard.at, `coração ~${firstHeartScroll.toFixed(1)} m, perigo em ${firstHazard.at} m`);
}

// 2. Coleta de coração: exatamente uma carga.
let impactTime = 0;
{
  const { session } = newGame();
  const charges = [];
  run(session, { seconds: 4, onEvent: (event) => event.type === 'heart' && charges.push(event.charges) });
  check('Coleta do coração H1 concede exatamente 1 carga', session.ledger.charges === 1 && charges.length === 1 && session.ledger.collected.has('H1'), `cargas ${session.ledger.charges}`);
}

// 3. Dano por asteroide, janela de decisão e simulação suspensa.
{
  const { session, config } = newGame();
  let hit = null;
  run(session, { seconds: 20, until: (s) => s.phase === 'impact', onEvent: (event) => event.type === 'hit' && (hit = event) });
  impactTime = session.sim.time;
  check('Dano por asteroide abre a janela de recuperação', hit?.cause === 'asteroid' && session.phase === 'impact' && hit.canRewind, `t ${impactTime.toFixed(3)} s`);
  const tick = session.sim.tick;
  run(session, { seconds: config.recoveryWindowSeconds * 0.5 });
  check('Durante a janela a simulação fica suspensa', session.sim.tick === tick && session.phase === 'impact', `tick ${session.sim.tick}`);
  check('O prazo da janela continua correndo', Math.abs(session.impact.remaining - config.recoveryWindowSeconds * 0.5) < 0.05, `restam ${session.impact.remaining.toFixed(2)} s`);
  check('Sonar fica desligado fora do voo', session.requestSonar('teste') === false && session.sim.sonars.length === 0);

  // 4. Rewind: giro da ampulheta, uma carga, estado seguro, vida restaurada, futuro descartado.
  const before = session.ledger.charges;
  const ok = session.requestRewind('knob');
  const again = session.requestRewind('knob');
  check('Rewind aceito e consome exatamente 1 carga', ok && session.ledger.charges === before - 1 && session.ledger.consumed.length === 1, `cargas ${before} → ${session.ledger.charges}`);
  check('Pedidos repetidos durante o giro da ampulheta são recusados', again === false && session.phase === 'winding' && session.ledger.consumed.length === 1);
  const frozenTick = session.sim.tick;
  const windupStart = session.realTime;
  run(session, { seconds: config.rewindWindupSeconds * 0.5 });
  check(
    'No giro da ampulheta o mundo fica parado e a tela ainda não rebobina',
    session.phase === 'winding' && session.sim.tick === frozenTick && session.display() === session.sim && session.rewindProgress() === 0,
    `giro ${(session.windupProgress() * 100).toFixed(0)}%`
  );
  let started = null;
  run(session, { seconds: config.rewindWindupSeconds, until: (s) => s.phase === 'rewinding', onEvent: (event) => event.type === 'rewind-start' && (started = event) });
  const windup = session.realTime - windupStart;
  check('A reprodução do rewind começa após a sequência da ampulheta', Boolean(started) && Math.abs(windup - config.rewindWindupSeconds) < 0.02, `giro ${windup.toFixed(3)} s`);
  check('Pedidos durante a reprodução também são recusados', session.requestRewind('knob') === false && session.ledger.consumed.length === 1);
  run(session, { seconds: config.rewindPlaybackSeconds + 0.1, until: (s) => s.phase === 'playing' });
  const back = impactTime - session.sim.time;
  check('Retorno ~3 s antes do impacto', Math.abs(back - config.rewindBackSeconds) < 0.2, `voltou ${back.toFixed(2)} s`);
  check('Vida restaurada e proteção ativa', session.sim.ship.hp === config.lives && session.sim.ship.invuln > 0.9);
  check('Estado restaurado sem sobreposição com perigos', isSafeState(session.sim, { course: session.course, config }));
  check('Histórico descarta o futuro abandonado', session.history.last().time <= session.sim.time + 1e-9);
  const ids = session.sim.asteroids.map((asteroid) => asteroid.id);
  check('Sem entidades duplicadas após o rewind', new Set(ids).size === ids.length, `asteroides ${ids.join(',')}`);
}

// 5. Coração já coletado não concede outra carga depois de voltar no tempo.
{
  const { session } = newGame();
  run(session, { seconds: 3.2 });
  const collectedAt = session.ledger.collected.get('H1')?.time;
  session.debug.spawnAsteroid({ dx: 6, dy: 0, speed: 8 });
  run(session, { seconds: 3, until: (s) => s.phase === 'impact' });
  const ok = session.requestRewind('knob');
  run(session, { seconds: rewindTime(session.config), until: (s) => s.phase === 'playing' });
  const restored = session.sim.time;
  const gained = [];
  run(session, { seconds: 4, onEvent: (event) => event.type === 'heart' && gained.push(event.id) });
  check('Rewind para antes da coleta do coração', ok && restored < collectedAt, `coletado em ${collectedAt?.toFixed(2)} s, voltou para ${restored.toFixed(2)} s`);
  check('Coração coletado não reaparece nem concede nova carga', gained.length === 0 && session.ledger.charges === 0 && session.ledger.collected.size === 1);
}

// 6. Dano por projétil.
{
  const { session } = newGame();
  run(session, { seconds: 1 });
  session.debug.spawnProjectile({ dx: 6, dy: 0, speed: 14 });
  let hit = null;
  run(session, { seconds: 2, until: (s) => s.phase === 'impact', onEvent: (event) => event.type === 'hit' && (hit = event) });
  check('Dano por projétil', hit?.cause === 'projectile', hit ? `causa ${hit.cause}` : 'sem impacto');
}

// 7. Emissores do percurso disparam projéteis em direção à nave.
{
  const { session, course, config } = newGame({ startCharges: 3 });
  const plan = createAutopilot(course, config);
  let shot = null;
  run(session, {
    seconds: 20,
    input: (sim) => plan(sim, session.ledger.collected),
    onEvent: (event) => event.type === 'shot' && !shot && (shot = event),
    until: () => Boolean(shot)
  });
  const projectile = session.sim.projectiles.at(-1);
  check('Emissor do percurso dispara em direção à nave', shot?.id === 'E1' && projectile?.vx < 0, shot ? `${shot.id} em t ${session.sim.time.toFixed(2)} s` : 'sem disparo');
}

// 8. Fim sem carga.
{
  const { session, config } = newGame();
  let ended = null;
  run(session, { seconds: 2.2, input: { x: 0, y: 1 } });
  run(session, { seconds: 25, onEvent: (event) => event.type === 'gameover' && (ended = event), until: (s) => s.phase === 'gameover' });
  check('Sem carga, o impacto termina a partida', ended?.reason === 'sem-carga' && session.ledger.charges === 0, ended?.reason || session.phase);
  check('Sem carga, a recusa vem do registro', session.requestRewind('knob') === false && session.ledger.consumed.length === 0);
  void config;
}

// 9. Fim depois que a janela expira.
{
  const { session, config } = newGame();
  run(session, { seconds: 20, until: (s) => s.phase === 'impact' });
  run(session, { seconds: config.recoveryWindowSeconds + 0.2, until: (s) => s.phase === 'gameover' });
  check('Janela expirada termina a partida', session.phase === 'gameover' && session.outcome.reason === 'janela-expirou' && session.ledger.charges === 1);
}

// 10. Reinício completo.
{
  const { session, config } = newGame();
  run(session, { seconds: 20, until: (s) => s.phase === 'impact' });
  session.requestRewind('knob');
  run(session, { seconds: 1.2 });
  session.start();
  check(
    'Reinício zera simulação, registro e histórico',
    session.phase === 'playing' && session.sim.tick === 0 && session.ledger.charges === config.startCharges && session.ledger.collected.size === 0 && session.ledger.consumed.length === 0 && session.history.length === 1
  );
}

// 11. Pausa e retomada sem saltos de tempo.
{
  const { session } = newGame();
  run(session, { seconds: 1 });
  const t = session.sim.time;
  session.pause();
  run(session, { seconds: 5 });
  const paused = session.sim.time;
  session.resume();
  session.frame(1 / 60, neutral);
  const jump = session.sim.time - t;
  check('Pausa congela o tempo da simulação', paused === t);
  check('Retomada avança só o quadro seguinte', jump > 0 && jump < 1 / 60 + SIM_STEP_SECONDS + 1e-9, `${(jump * 1000).toFixed(2)} ms`);
}

// 12. Histórico curto e rewinds sucessivos.
{
  const { session, config } = newGame({ startCharges: 3 });
  run(session, { seconds: 0.5 });
  session.debug.spawnAsteroid({ dx: 4, speed: 10 });
  run(session, { seconds: 2, until: (s) => s.phase === 'impact' });
  const first = session.sim.time;
  session.requestRewind('knob');
  run(session, { seconds: rewindTime(config), until: (s) => s.phase === 'playing' });
  const restoredFirst = session.sim.time;
  check('Histórico curto usa o primeiro estado seguro', session.phase === 'playing' && restoredFirst < first && restoredFirst <= 0.05, `impacto ${first.toFixed(2)} s → ${restoredFirst.toFixed(2)} s`);
  run(session, { seconds: config.protectionSeconds + 0.1 });
  session.debug.spawnAsteroid({ dx: 3, speed: 10 });
  run(session, { seconds: 2, until: (s) => s.phase === 'impact' });
  const second = session.requestRewind('knob');
  run(session, { seconds: rewindTime(config), until: (s) => s.phase === 'playing' });
  check('Rewinds sucessivos consomem uma carga cada', second && session.ledger.consumed.length === 2 && session.ledger.charges === 1, `cargas ${session.ledger.charges}`);
}

// 13. Capacidade do histórico.
{
  const { session } = newGame({ lives: 99 });
  run(session, { seconds: 9, input: { x: 0, y: 1 }, until: (s) => s.phase !== 'playing' });
  check('Histórico guarda pelo menos 6 s', session.summary().history.seconds >= 6, `${session.summary().history.seconds} s`);
}

// 14. Snapshot e restauração exatos.
{
  const { session } = newGame();
  run(session, { seconds: 7 });
  const snapshot = snapshotSim(session.sim);
  const json = JSON.stringify(snapshot);
  run(session, { seconds: 1 });
  restoreSim(session.sim, snapshot);
  check('Snapshot restaura o estado exato', JSON.stringify(snapshotSim(session.sim)) === json);
}

// 15. Compare the same terminal milestone across render rates. An automatic
// button press is sampled at frame end, so equal wall time can differ by up to
// one render frame per collision; the fixed-step trajectory must still match.
{
  const pattern = (sim) => ({ x: Math.sin(sim.time * 0.9) * 0.4, y: Math.sin(sim.time * 1.7) });
  const finals = [30, 60, 120].map((fps) => {
    const { session } = newGame({ startCharges: 3 });
    const log = [];
    run(session, {
      fps,
      seconds: 35,
      input: pattern,
      onEvent: (event) => {
        if (event.type === 'hit' || event.type === 'heart') log.push(`${event.type}:${event.id}@${session.sim.tick}`);
      },
      until: (s) => { if (s.phase === 'impact') s.requestRewind('auto'); return s.phase === 'gameover'; }
    });
    const s = session.sim;
    return JSON.stringify({ phase: session.phase, tick: s.tick, x: s.ship.ox.toFixed(6), y: s.ship.oy.toFixed(6), asteroids: s.asteroids.length, rng: s.rng, log });
  });
  check('Comportamento idêntico a 30, 60 e 120 fps', finals[0] === finals[1] && finals[1] === finals[2], finals[0].slice(0, 140));
}

// 16. Percurso completo até o portal com o piloto de teste.
{
  const { session, course, config } = newGame();
  const plan = createAutopilot(course, config);
  let victory = null;
  run(session, {
    seconds: 70,
    input: (sim) => plan(sim, session.ledger.collected),
    onEvent: (event) => event.type === 'victory' && (victory = event),
    until: (s) => {
      if (s.phase === 'impact') s.requestRewind('auto');
      return s.phase === 'victory' || s.phase === 'gameover';
    }
  });
  check('Percurso completo até o portal', Boolean(victory), victory ? `${victory.time.toFixed(1)} s, corações ${victory.hearts}` : session.phase);
}

// 17. Sonar: explode a pedra à frente e respeita a recarga.
{
  const { session, config } = newGame();
  run(session, { seconds: 1 });
  session.debug.spawnAsteroid({ dx: 6, dy: 0, speed: 0 });
  const id = session.sim.asteroids.at(-1).id;
  const fired = session.requestSonar('teste');
  let pulse = null;
  const rocks = [];
  run(session, {
    seconds: config.sonarCooldownSeconds * 0.5,
    onEvent: (event) => {
      if (event.type === 'sonar') pulse = event;
      if (event.type === 'rock') rocks.push(event.id);
    }
  });
  check(
    'Sonar explode a pedra à frente',
    fired && Boolean(pulse) && rocks.includes(id) && !session.sim.asteroids.some((asteroid) => asteroid.id === id) && session.phase === 'playing',
    `pedras ${rocks.join(',') || 'nenhuma'}`
  );
  const waits = [];
  const early = session.requestSonar('teste');
  for (const event of session.drainEvents()) if (event.type === 'sonar-wait') waits.push(event);
  run(session, { seconds: config.sonarCooldownSeconds });
  const ready = session.requestSonar('teste');
  check('Sonar respeita a recarga', early === false && waits.length === 1 && ready === true, `recarga ${config.sonarCooldownSeconds} s`);
}

// 18. Sonar: só o cone à frente, e projéteis seguem voando.
{
  const { session } = newGame();
  run(session, { seconds: 1 });
  session.debug.spawnAsteroid({ dx: 2, dy: 9, speed: 0 });
  session.debug.spawnAsteroid({ dx: -16, dy: 0, speed: 0 });
  session.debug.spawnProjectile({ dx: 16, dy: 0, speed: 0 });
  const asteroids = session.sim.asteroids.map((asteroid) => asteroid.id).join(',');
  const projectiles = session.sim.projectiles.map((projectile) => projectile.id).join(',');
  session.requestSonar('teste');
  run(session, { seconds: 0.5 });
  check(
    'Sonar ignora pedras fora do cone e projéteis',
    session.sim.asteroids.map((asteroid) => asteroid.id).join(',') === asteroids &&
      session.sim.projectiles.map((projectile) => projectile.id).join(',') === projectiles &&
      session.phase === 'playing'
  );
}

// 19. Rewind para antes do sonar devolve a pedra, o pulso e a recarga.
{
  const { session, config } = newGame({ startCharges: 1, rewindBackSeconds: 1.5 });
  run(session, { seconds: 1 });
  session.debug.spawnAsteroid({ dx: 48, dy: 0, speed: 0 });
  const id = session.sim.asteroids.at(-1).id;
  run(session, { seconds: 2.2 });
  session.requestSonar('teste');
  run(session, { seconds: 0.4 });
  const gone = !session.sim.asteroids.some((asteroid) => asteroid.id === id);
  session.debug.spawnAsteroid({ dx: 3, dy: 0, speed: 10 });
  run(session, { seconds: 2, until: (s) => s.phase === 'impact' });
  session.requestRewind('knob');
  run(session, { seconds: rewindTime(config), until: (s) => s.phase === 'playing' });
  const back = session.sim.asteroids.some((asteroid) => asteroid.id === id);
  check(
    'Rewind para antes do sonar devolve a pedra',
    gone && back && session.sim.sonars.length === 0 && session.sim.ship.sonar === 0,
    `voltou para ${session.sim.time.toFixed(2)} s`
  );
}

// 20. Sonar com o mesmo resultado a 30, 60 e 120 fps.
{
  const finals = [30, 60, 120].map((fps) => {
    const { session, course, config } = newGame({ startCharges: 3 });
    const plan = createAutopilot(course, config);
    const log = [];
    run(session, {
      fps,
      seconds: 20,
      input: (sim) => ({ ...plan(sim, session.ledger.collected), sonar: sim.tick % 150 === 0 }),
      onEvent: (event) => {
        if (event.type === 'rock' || event.type === 'sonar' || event.type === 'hit') log.push(`${event.type}:${event.id}`);
      },
      until: (s) => { if (s.phase === 'impact') s.requestRewind('auto'); return s.phase === 'gameover'; }
    });
    const s = session.sim;
    return JSON.stringify({
      tick: s.tick,
      x: s.ship.ox.toFixed(6),
      y: s.ship.oy.toFixed(6),
      asteroids: s.asteroids.map((asteroid) => `${asteroid.id}:${asteroid.x.toFixed(4)}`),
      rng: s.rng,
      log
    });
  });
  const rocks = (finals[0].match(/rock:/g) || []).length;
  check('Sonar idêntico a 30, 60 e 120 fps', rocks > 0 && finals[0] === finals[1] && finals[1] === finals[2], `${rocks} pedra(s) explodida(s)`);
}

// 21. Segurar acelera o percurso; soltar volta à velocidade normal.
{
  const { session, config } = newGame({ lives: 99 });
  const held = { x: 0, y: 0, boost: true };
  const speed = (input) => {
    const { scroll, time } = session.sim;
    run(session, { seconds: 0.5, input });
    return (session.sim.scroll - scroll) / (session.sim.time - time);
  };
  run(session, { seconds: 0.5 });
  const base = speed(neutral);
  run(session, { seconds: 1.5, input: held });
  const fast = speed(held);
  const boosted = session.sim.ship.boost;
  run(session, { seconds: 3 });
  const back = speed(neutral);
  check(
    'Segurar acelera o percurso',
    Math.abs(base - config.scrollSpeed) < 0.01 && Math.abs(fast - config.scrollSpeed * config.boostMultiplier) < 0.05 && boosted === 1,
    `${base.toFixed(2)} → ${fast.toFixed(2)} m/s`
  );
  check('Soltar volta à velocidade normal', Math.abs(back - config.scrollSpeed) < 0.01 && session.sim.ship.boost === 0, `${back.toFixed(2)} m/s`);
}

// 22. Aceleração com o mesmo resultado a 30, 60 e 120 fps (até o primeiro impacto, se houver).
{
  const finals = [30, 60, 120].map((fps) => {
    const { session, course, config } = newGame();
    const plan = createAutopilot(course, config);
    run(session, {
      fps,
      seconds: 16,
      input: (sim) => ({ ...plan(sim, session.ledger.collected), boost: Math.floor(sim.time / 1.25) % 2 === 1 }),
      until: (s) => s.phase !== 'playing'
    });
    const s = session.sim;
    return JSON.stringify({ phase: session.phase, tick: s.tick, scroll: s.scroll.toFixed(6), y: s.ship.oy.toFixed(6), boost: s.ship.boost.toFixed(6), rng: s.rng });
  });
  check('Aceleração idêntica a 30, 60 e 120 fps', finals[0] === finals[1] && finals[1] === finals[2], finals[0].slice(0, 110));
}

// 23. O rewind devolve a velocidade daquele instante.
{
  const { session, config } = newGame({ startCharges: 1, rewindBackSeconds: 2.5 });
  const held = { x: 0, y: 0, boost: true };
  run(session, { seconds: 1.5 });
  run(session, { seconds: 1.5, input: held });
  session.debug.spawnAsteroid({ dx: 3, dy: 0, speed: 10 });
  run(session, { seconds: 2, input: held, until: (s) => s.phase === 'impact' });
  const atImpact = session.sim.ship.boost;
  session.requestRewind('knob');
  run(session, { seconds: rewindTime(config), input: held, until: (s) => s.phase === 'playing' });
  check(
    'Rewind devolve a velocidade daquele instante',
    atImpact > 0.9 && session.phase === 'playing' && session.sim.time < 1.5 && session.sim.ship.boost === 0,
    `impacto com aceleração ${atImpact.toFixed(2)}, voltou para ${session.sim.time.toFixed(2)} s`
  );
}

const failed = results.filter((result) => !result.ok);
for (const result of results) {
  console.log(`${result.ok ? 'ok  ' : 'FALHA'} ${result.name}${result.detail ? ` — ${result.detail}` : ''}`);
}
console.log(`\n${results.length - failed.length}/${results.length} verificações passaram.`);
if (failed.length) process.exit(1);
