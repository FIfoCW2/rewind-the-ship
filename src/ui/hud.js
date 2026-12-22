import { SHIP_ARM_X } from '../coordinates.js';
import { FAST_FORWARD, KNOB_TURN, ROTATE_CCW, SONAR } from './icons.js';

const HEART_ICON =
  '<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21 C 5 15.5 1 12 1 7 A 5.6 5.6 0 0 1 12 4.6 A 5.6 5.6 0 0 1 23 7 C 23 12 19 15.5 12 21 Z"/></svg>';
const CELL_ICON = '<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 1 L22 6.5 V15.5 L12 21 L2 15.5 V6.5 Z"/></svg>';

const TIPS = {
  start: 'Colete o coração à frente: cada coração vale uma carga de rewind.',
  pylons: 'Postes e arcos elétricos também danificam. Voe acima deles.',
  'first-asteroid': 'Asteroide à frente! Espaço ou um toque rápido na tela dispara o sonar e explode a pedra. Se bater, gire o knob ou pressione R.',
  emitter: 'Emissor à frente: os disparos laranja miram na nave.',
  'first-heart': 'Coração coletado: 1 carga de rewind guardada no knob.',
  heart: '+1 carga de rewind.',
  'heart-full': 'Cargas no máximo: este coração continua no percurso.',
  'rewind-end': 'Vida restaurada. A nave fica protegida por um instante.',
  'sem-impacto': 'O knob só rebobina depois de um impacto.',
  'sem-carga': 'Sem carga de coração. Colete corações para poder rebobinar.',
  survived: 'Impacto! Uma vida a menos.'
};

const END_REASONS = {
  'sem-carga': 'A nave foi atingida sem carga de coração para rebobinar.',
  'janela-expirou': 'A janela de recuperação terminou antes do rewind.'
};

const CAUSES = {
  asteroid: 'asteroide',
  projectile: 'projétil',
  emitter: 'emissor',
  pylon: 'poste',
  arc: 'arco elétrico'
};

function element(tag, className, html = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html) node.innerHTML = html;
  return node;
}

function timecode(seconds) {
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const secs = Math.floor(total % 60);
  const frames = Math.floor((total % 1) * 24);
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

export function createHud(stage, { config, state, actions, course, level, levels }) {
  const hud = element('div', 'hud');
  hud.innerHTML = `
    <div class="hud-top">
      <div class="hud-brand">REWIND THE SHIP <small>${level.name}</small></div>
      <div class="hud-stat"><span class="hud-label">Vida</span><span class="pips life-pips"></span></div>
      <div class="hud-stat"><span class="hud-label">Cargas</span><span class="pips charge-pips"></span></div>
      <div class="hud-stat"><span class="hud-label">Sonar</span><span class="sonar-meter" title="Sonar: Espaço ou toque rápido na tela">${SONAR}</span></div>
      <div class="hud-progress">
        <span class="hud-label">Percurso</span>
        <div class="progress-track"><div class="progress-fill"></div><div class="progress-marks"></div><div class="progress-ship"></div></div>
        <span class="progress-value">0%</span>
      </div>
      <div class="hud-buttons">
        <button type="button" class="icon-button spin-button" title="Giro 360° (E)" aria-label="Giro 360 graus">⟳</button>
        <button type="button" class="icon-button pause-button" title="Pausar (P)" aria-label="Pausar">II</button>
        <button type="button" class="icon-button sound-button" title="Som (M)" aria-label="Som">♪</button>
        <button type="button" class="icon-button panel-button" title="Painel técnico (H)" aria-label="Painel técnico">⚙</button>
      </div>
    </div>
    <div class="tape-indicator rew"><span class="tape-icon">${ROTATE_CCW}</span> REW <span class="tape-time">00:00:00</span></div>
    <div class="tape-indicator play"><span class="tape-icon">▶</span> PLAY</div>
    <div class="tape-indicator ff"><span class="tape-icon">${FAST_FORWARD}</span> FF</div>
    <div class="impact-prompt" role="alert">
      <strong class="impact-title">IMPACTO!</strong>
      <span class="impact-text"></span>
      <div class="impact-timer"><div class="impact-timer-fill"></div></div>
    </div>
    <div class="toast" aria-live="polite"></div>
  `;
  stage.append(hud);

  const lifePips = hud.querySelector('.life-pips');
  const chargePips = hud.querySelector('.charge-pips');
  const progressFill = hud.querySelector('.progress-fill');
  const progressShip = hud.querySelector('.progress-ship');
  const progressValue = hud.querySelector('.progress-value');
  const progressMarks = hud.querySelector('.progress-marks');
  const rew = hud.querySelector('.tape-indicator.rew');
  const rewTime = hud.querySelector('.tape-time');
  const play = hud.querySelector('.tape-indicator.play');
  const ff = hud.querySelector('.tape-indicator.ff');
  const prompt = hud.querySelector('.impact-prompt');
  const promptText = hud.querySelector('.impact-text');
  const promptTitle = hud.querySelector('.impact-title');
  const timerFill = hud.querySelector('.impact-timer-fill');
  const sonarMeter = hud.querySelector('.sonar-meter');
  const sonarArcs = [...sonarMeter.querySelectorAll('.sonar-arc')];
  const toast = hud.querySelector('.toast');
  const soundButton = hud.querySelector('.sound-button');
  hud.querySelector('.spin-button').addEventListener('click', () => actions.spin());
  hud.querySelector('.pause-button').addEventListener('click', () => actions.togglePause());
  soundButton.addEventListener('click', () => setSound(actions.toggleSound()));
  hud.querySelector('.panel-button').addEventListener('click', () => document.dispatchEvent(new CustomEvent('rts:panel')));

  const startX = SHIP_ARM_X;
  const total = course.finishX - startX;
  const heartMarks = new Map();
  for (const heart of course.hearts) {
    const mark = element('i', 'mark heart');
    mark.style.left = `${(((heart.x - 4 - startX) / total) * 100).toFixed(2)}%`;
    progressMarks.append(mark);
    heartMarks.set(heart.id, mark);
  }
  for (const emitter of course.emitters) {
    const mark = element('i', 'mark hazard');
    mark.style.left = `${(((emitter.x - 6 - startX) / total) * 100).toFixed(2)}%`;
    progressMarks.append(mark);
  }

  // Telas
  const screens = {
    title: screen('title-screen', `
      <p class="kicker">EXPEDIÇÃO 0${level.number} / ${level.name.toUpperCase()}</p>
      <h1 class="game-title"><span>REWIND</span><small>THE SHIP</small></h1>
      <p class="lead">${level.line}<br>O tempo dá uma segunda chance.</p>
      <nav class="level-select" aria-label="Escolher fase">${levels.map(item => `<button type="button" class="level-choice ${item.id === level.id ? 'chosen' : ''}" data-level="${item.id}" aria-pressed="${item.id === level.id}"><b>0${item.number}</b> ${item.name}</button>`).join('')}</nav>
      <button type="button" class="primary start-button">INICIAR EXPEDIÇÃO →</button>
      <ul class="howto">
        <li><kbd>W A S D</kbd> / setas · pilotar <span>✦</span> <kbd>Shift</kbd> · impulso <span>✦</span> <kbd>E</kbd> · giro</li>
        <li><kbd>Espaço</kbd> · sonar <span>✦</span> <kbd>R</kbd> / knob · rewind</li>
        <li>Colete corações. Após um impacto, rebobine para recuperar a vida.</li>
        <li class="touch-only">Use o direcional e o knob. Toque na cena para disparar; segure para acelerar.</li>
      </ul>
      <label class="quality-label">GRÁFICOS <select class="quality-select" aria-label="Qualidade gráfica"><option value="low">Leve</option><option value="balanced">Equilibrado</option><option value="cinematic">Cinemático</option></select></label>
      <label class="check"><input type="checkbox" class="reduced-toggle"> Efeitos visuais reduzidos</label>
    `),
    pause: screen('pause-screen', `
      <p class="kicker">Fita parada</p>
      <h2>PAUSA</h2>
      <div class="screen-actions">
        <button type="button" class="menu-button">Escolher fase</button>
        <button type="button" class="primary resume-button">Continuar</button>
        <button type="button" class="restart-button">Reiniciar partida</button>
      </div>
      <label class="check"><input type="checkbox" class="reduced-toggle"> Efeitos visuais reduzidos</label>
    `),
    over: screen('over-screen', `
      <p class="kicker">Fim da fita</p>
      <h2>FIM DE PARTIDA</h2>
      <p class="lead end-reason"></p>
      <p class="end-stats"></p>
      <button type="button" class="primary restart-button">Jogar de novo</button>
      <button type="button" class="menu-button">Escolher fase</button>
      <p class="hint">Enter também reinicia.</p>
    `),
    victory: screen('victory-screen', `
      <p class="kicker">${level.name} concluída</p>
      <h2>${level.number === levels.length ? 'EXPEDIÇÃO CONCLUÍDA' : 'PORTAL ALCANÇADO'}</h2>
      <p class="lead end-stats"></p>
      ${level.number < levels.length ? '<button type="button" class="primary next-level-button">Próxima fase →</button>' : ''}
      <button type="button" class="primary restart-button">Jogar de novo</button>
      <button type="button" class="menu-button">Escolher fase</button>
      <p class="hint">Enter também reinicia.</p>
    `)
  };

  function screen(className, html) {
    const wrap = element('div', `screen ${className}`);
    const card = element('div', 'screen-card', html);
    wrap.append(card);
    stage.append(wrap);
    wrap.hidden = true;
    return wrap;
  }

  for (const button of screens.title.querySelectorAll('[data-level]')) button.addEventListener('click', () => actions.selectLevel(button.dataset.level));
  for (const wrap of Object.values(screens)) {
    wrap.querySelector('.next-level-button')?.addEventListener('click', () => actions.nextLevel());
    wrap.querySelector('.menu-button')?.addEventListener('click', () => actions.menu());
    wrap.querySelector('.start-button')?.addEventListener('click', () => actions.start());
    wrap.querySelector('.resume-button')?.addEventListener('click', () => actions.resume());
    wrap.querySelectorAll('.restart-button').forEach((button) => button.addEventListener('click', () => actions.restart()));
    wrap.querySelectorAll('.reduced-toggle').forEach((input) => {
      input.addEventListener('change', () => {
        actions.setReducedEffects(input.checked);
        syncReduced();
      });
    });
  }

  const qualitySelect = screens.title.querySelector('.quality-select');
  qualitySelect.value = document.documentElement.dataset.quality || 'balanced';
  qualitySelect.addEventListener('change', () => {
    const url = new URL(location.href);
    url.searchParams.set('quality', qualitySelect.value);
    location.assign(url);
  });

  function syncReduced() {
    document.querySelectorAll('.reduced-toggle').forEach((input) => {
      input.checked = state.effectsReduced;
    });
    document.body.classList.toggle('reduced-effects', state.effectsReduced);
  }
  syncReduced();

  let toastTimer = 0;
  let seenTips = new Set();
  let firstHeart = true;

  function showToast(key, text = TIPS[key], ms = 3200) {
    if (!text) return;
    toast.textContent = text;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), ms);
  }

  function tipOnce(key) {
    if (seenTips.has(key)) return;
    seenTips.add(key);
    showToast(key);
  }

  let playTimer = 0;
  function onEvent(event) {
    switch (event.type) {
      case 'start':
        seenTips = new Set();
        firstHeart = true;
        tipOnce('start');
        break;
      case 'tip':
        tipOnce(event.id);
        break;
      case 'emitter':
        tipOnce('emitter');
        break;
      case 'heart':
        if (firstHeart) {
          firstHeart = false;
          showToast('first-heart');
        } else {
          showToast('heart');
        }
        bump(chargePips);
        break;
      case 'heart-full':
        showToast('heart-full');
        break;
      case 'hit':
        if (event.survived) showToast('survived');
        break;
      case 'rewind-end':
        showToast('rewind-end', TIPS['rewind-end'], 2200);
        play.classList.add('visible');
        clearTimeout(playTimer);
        playTimer = setTimeout(() => play.classList.remove('visible'), 1100);
        break;
      case 'rewind-denied':
        if (event.reason === 'sem-impacto' || event.reason === 'sem-carga') showToast(event.reason, TIPS[event.reason], 2200);
        break;
      case 'sonar-wait':
        restartAnimation(sonarMeter, 'denied');
        break;
      default:
        break;
    }
  }

  function restartAnimation(node, name) {
    node.classList.remove(name);
    void node.offsetWidth;
    node.classList.add(name);
  }

  function bump(node) {
    restartAnimation(node, 'bump');
  }

  const last = {};
  function changed(key, value) {
    if (last[key] === value) return false;
    last[key] = value;
    return true;
  }

  function pips(container, key, count, filled, icon, extraClass) {
    const signature = `${count}/${filled}`;
    if (!changed(key, signature)) return;
    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const pip = element('span', `pip ${extraClass}${i < filled ? ' on' : ''}`, icon);
      container.append(pip);
    }
  }

  function showScreen(name) {
    for (const [key, wrap] of Object.entries(screens)) wrap.hidden = key !== name;
  }

  function update(current, display, { rewindProgress, boosting = false }) {
    const phase = state.mode === 'preview' ? 'preview' : current.phase;
    // FF e PLAY ocupam o mesmo canto da fita.
    if (changed('boosting', boosting) && boosting) {
      clearTimeout(playTimer);
      play.classList.remove('visible');
    }
    ff.classList.toggle('visible', boosting);
    if (changed('phase', phase)) {
      hud.dataset.phase = phase;
      document.body.dataset.phase = phase;
      if (phase === 'title') showScreen('title');
      else if (phase === 'paused') showScreen('pause');
      else if (phase === 'gameover') {
        const outcome = current.outcome;
        screens.over.querySelector('.end-reason').textContent = END_REASONS[outcome.reason] || 'A partida terminou.';
        const cause = current.impact ? CAUSES[current.impact.cause] || current.impact.cause : null;
        screens.over.querySelector('.end-stats').textContent =
          `Percurso ${(outcome.progress * 100).toFixed(0)}% · ${outcome.time.toFixed(1)} s${cause ? ` · atingida por ${cause}` : ''}`;
        showScreen('over');
      } else if (phase === 'victory') {
        const outcome = current.outcome;
        screens.victory.querySelector('.end-stats').textContent =
          `${outcome.time.toFixed(1)} s de voo · ${outcome.hearts} de ${course.hearts.length} corações · ${outcome.rewinds} rewind(s) usados · ${outcome.charges} carga(s) sobrando`;
        showScreen('victory');
      } else showScreen(null);
    }
    if (phase === 'preview' || !display) return;

    const ledger = current.ledger;
    pips(lifePips, 'life', config.lives, display.ship.hp, CELL_ICON, 'life');
    pips(chargePips, 'charges', config.maxCharges, ledger.charges, HEART_ICON, 'charge');

    const progress = current.progress(display);
    if (changed('progress', Math.round(progress * 400))) {
      progressFill.style.width = `${(progress * 100).toFixed(2)}%`;
      progressShip.style.left = `${(progress * 100).toFixed(2)}%`;
      progressValue.textContent = `${Math.round(progress * 100)}%`;
    }
    if (changed('collected', ledger.collected.size)) {
      for (const [id, mark] of heartMarks) mark.classList.toggle('taken', ledger.collected.has(id));
    }

    // Os três arcos do ícone acendem conforme a recarga; aceso por inteiro, o sonar está pronto.
    const cooldown = config.sonarCooldownSeconds;
    const recharged = cooldown > 0 ? 1 - Math.min(1, display.ship.sonar / cooldown) : 1;
    const arcsLit = recharged >= 1 ? sonarArcs.length : Math.floor(recharged * sonarArcs.length);
    if (changed('sonar', arcsLit)) {
      sonarMeter.classList.toggle('ready', arcsLit === sonarArcs.length);
      sonarArcs.forEach((arc, i) => arc.classList.toggle('on', i < arcsLit));
    }

    const rewinding = rewindProgress !== null;
    rew.classList.toggle('visible', rewinding);
    if (rewinding) rewTime.textContent = timecode(display.time);

    const impact = phase === 'impact' ? current.impact : null;
    prompt.classList.toggle('visible', Boolean(impact));
    if (impact) {
      const mode = impact.canRewind ? 'can' : 'cannot';
      if (changed('promptMode', mode)) {
        prompt.classList.toggle('can', impact.canRewind);
        promptTitle.textContent = impact.canRewind ? 'IMPACTO! REBOBINE' : 'IMPACTO';
        promptText.innerHTML = impact.canRewind
          ? `<span class="prompt-icon">${KNOB_TURN}</span>Pressione R ou gire o knob no sentido anti-horário`
          : 'Sem carga de coração para rebobinar.';
      }
      const ratio = impact.canRewind ? impact.remaining / impact.window : 0;
      timerFill.style.transform = `scaleX(${ratio.toFixed(3)})`;
    } else {
      changed('promptMode', null);
    }
  }

  function setSound(on) {
    soundButton.classList.toggle('off', !on);
    soundButton.setAttribute('aria-label', on ? 'Som ligado' : 'Som desligado');
  }

  function hideAll() {
    hud.hidden = true;
    for (const wrap of Object.values(screens)) wrap.hidden = true;
  }

  return { update, onEvent, setSound, hideAll, showToast };
}
