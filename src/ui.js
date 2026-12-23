const WINGS = [
  ['Wing_Front_L', 'Asa dianteira esquerda'],
  ['Wing_Front_R', 'Asa dianteira direita'],
  ['Wing_Rear_L', 'Asa traseira esquerda'],
  ['Wing_Rear_R', 'Asa traseira direita']
];

const PHASES = {
  title: 'abertura',
  playing: 'voo',
  paused: 'pausa',
  impact: 'impacto',
  winding: 'giro da ampulheta',
  rewinding: 'rewind',
  gameover: 'fim',
  victory: 'vitória'
};

export function createState() {
  return {
    mode: 'game',
    paused: false,
    time: 0,
    animar: 1,
    percurso: 0,
    velocidade: 18,
    altitude: 0,
    batimento: 18,
    tempestade: 0.8,
    luzAmbar: 1,
    potencia: 0.65,
    pulleyAuto: true,
    pulleyAngle: 0,
    hourglass: { height: 0, flip: 0, sway: 0 },
    wingOffsets: { Wing_Front_L: 0, Wing_Front_R: 0, Wing_Rear_L: 0, Wing_Rear_R: 0 },
    showColliders: false,
    effectsReduced: false
  };
}

function slider(label, bag, key, min, max, step, format) {
  const wrap = document.createElement('label');
  wrap.className = 'field';
  const name = document.createElement('span');
  name.textContent = label;
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(bag[key]);
  const out = document.createElement('b');
  const paint = () => {
    out.textContent = format(Number(input.value));
  };
  input.addEventListener('input', () => {
    bag[key] = Number(input.value);
    paint();
  });
  paint();
  wrap.append(name, input, out);
  return { wrap, input, paint };
}

function button(text, onClick) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = text;
  element.addEventListener('click', onClick);
  return element;
}

function group(title) {
  const wrap = document.createElement('div');
  wrap.className = 'group';
  const heading = document.createElement('h2');
  heading.textContent = title;
  wrap.append(heading);
  return wrap;
}

/** Painel técnico, recolhido por padrão: prévia do Blender, nave, volumes e ajustes do rewind. */
export function createUi(state, config, actions) {
  const panel = document.createElement('aside');
  panel.id = 'panel';
  panel.className = 'collapsed';
  panel.innerHTML = `
    <div class="panel-head">
      <div><strong>Painel técnico</strong><p id="status-line"></p></div>
      <button type="button" id="fold">Abrir</button>
    </div>
    <div id="panel-body"></div>
  `;
  const body = panel.querySelector('#panel-body');
  const status = panel.querySelector('#status-line');
  const foldBtn = panel.querySelector('#fold');

  const modeRow = document.createElement('div');
  modeRow.className = 'row';
  const gameBtn = button('Partida', () => actions.setMode('game'));
  const previewBtn = button('Prévia Blender', () => actions.setMode('preview'));
  const pauseBtn = button('Pausar', () => actions.togglePause());
  const restartBtn = button('Reiniciar', () => actions.restart());
  const collisionBtn = button('Volumes', () => actions.toggleColliders());
  modeRow.append(gameBtn, previewBtn, pauseBtn, restartBtn, collisionBtn);
  body.append(modeRow);

  const scenery = group('Cenário e Prévia Blender');
  const fields = [
    ['Animar', 'animar', 0, 1, 0.01, (v) => v.toFixed(2)],
    ['Percurso (m)', 'percurso', -48, 192, 0.1, (v) => v.toFixed(1)],
    ['Velocidade (m/s)', 'velocidade', 0, 18, 0.1, (v) => v.toFixed(1)],
    ['Altitude (m)', 'altitude', -3, 5, 0.05, (v) => v.toFixed(2)],
    ['Batimento (°)', 'batimento', 0, 45, 0.5, (v) => v.toFixed(1)],
    ['Tempestade', 'tempestade', 0, 1, 0.01, (v) => v.toFixed(2)],
    ['Luz âmbar', 'luzAmbar', 0, 3, 0.01, (v) => v.toFixed(2)],
    ['Propulsor', 'potencia', 0, 2, 0.01, (v) => v.toFixed(2)]
  ];
  for (const [label, key, min, max, step, format] of fields) {
    scenery.append(slider(label, state, key, min, max, step, format).wrap);
  }
  body.append(scenery);

  const mechanisms = group('Roldanas');
  const pulley = document.createElement('label');
  pulley.className = 'field check';
  const auto = document.createElement('input');
  auto.type = 'checkbox';
  auto.checked = state.pulleyAuto;
  auto.addEventListener('change', () => {
    state.pulleyAuto = auto.checked;
  });
  pulley.append(auto, document.createTextNode(' Roldanas automáticas'));
  mechanisms.append(pulley);
  const pulleySlider = slider('Roldana mestre (rad)', state, 'pulleyAngle', -12, 12, 0.01, (v) => v.toFixed(2));
  pulleySlider.input.addEventListener('input', () => {
    state.pulleyAuto = false;
    auto.checked = false;
  });
  mechanisms.append(pulleySlider.wrap);
  body.append(mechanisms);

  const glass = group('Ampulheta');
  glass.append(
    slider('Altura (m)', state.hourglass, 'height', -0.108, 0.108, 0.001, (v) => v.toFixed(3)).wrap,
    slider('Inversão (°)', state.hourglass, 'flip', -180, 180, 1, (v) => v.toFixed(0)).wrap,
    slider('Balanço (°)', state.hourglass, 'sway', -18, 18, 0.5, (v) => v.toFixed(1)).wrap
  );
  body.append(glass);

  const wings = group('Ajuste por asa');
  for (const [key, label] of WINGS) {
    wings.append(slider(label, state.wingOffsets, key, -40, 40, 0.5, (v) => v.toFixed(1)).wrap);
  }
  body.append(wings);

  const rewind = group('Rewind e balanceamento');
  const tuning = [
    ['Janela após impacto (s)', 'recoveryWindowSeconds', 1, 6, 0.1, (v) => v.toFixed(1)],
    ['Volta preferida (s)', 'rewindBackSeconds', 1, 6, 0.1, (v) => v.toFixed(1)],
    ['Histórico (s)', 'historySeconds', 6, 12, 0.5, (v) => v.toFixed(1)],
    ['Giro da ampulheta antes do rewind (s)', 'rewindWindupSeconds', 0.3, 2, 0.05, (v) => v.toFixed(2)],
    ['Reprodução do rewind (s)', 'rewindPlaybackSeconds', 0.3, 2.5, 0.05, (v) => v.toFixed(2)],
    ['Proteção depois (s)', 'protectionSeconds', 0, 3, 0.1, (v) => v.toFixed(1)],
    ['Cargas máximas', 'maxCharges', 1, 5, 1, (v) => v.toFixed(0)],
    ['Cargas iniciais (próxima partida)', 'startCharges', 0, 5, 1, (v) => v.toFixed(0)],
    ['Limiar do knob (°)', 'knobThresholdDegrees', 45, 360, 5, (v) => v.toFixed(0)],
    ['Avanço do percurso (m/s)', 'scrollSpeed', 2, 24, 0.5, (v) => v.toFixed(1)],
    ['Aceleração ao segurar (×)', 'boostMultiplier', 1, 3, 0.05, (v) => v.toFixed(2)],
    ['Toque vira segurar após (s)', 'boostHoldSeconds', 0.1, 0.6, 0.01, (v) => v.toFixed(2)],
    ['Velocidade da nave (m/s)', 'pilotSpeed', 3, 24, 0.5, (v) => v.toFixed(1)]
  ];
  for (const [label, key, min, max, step, format] of tuning) {
    rewind.append(slider(label, config, key, min, max, step, format).wrap);
  }
  body.append(rewind);

  const sonar = group('Sonar');
  const sonarTuning = [
    ['Recarga (s)', 'sonarCooldownSeconds', 0.3, 4, 0.1, (v) => v.toFixed(1)],
    ['Alcance (m)', 'sonarRange', 6, 30, 0.5, (v) => v.toFixed(1)],
    ['Velocidade do eco (m/s)', 'sonarSpeed', 10, 120, 1, (v) => v.toFixed(0)],
    ['Abertura para cada lado (°)', 'sonarConeDegrees', 10, 45, 1, (v) => v.toFixed(0)]
  ];
  for (const [label, key, min, max, step, format] of sonarTuning) {
    sonar.append(slider(label, config, key, min, max, step, format).wrap);
  }
  body.append(sonar);

  const tests = group('Testes');
  const testRow = document.createElement('div');
  testRow.className = 'row';
  testRow.append(
    button('+1 carga', () => actions.debugCharge()),
    button('Asteroide de teste', () => actions.debugAsteroid()),
    button('Projétil de teste', () => actions.debugProjectile())
  );
  tests.append(testRow);
  const reduced = document.createElement('label');
  reduced.className = 'field check';
  const reducedInput = document.createElement('input');
  reducedInput.type = 'checkbox';
  reducedInput.className = 'reduced-toggle';
  reducedInput.checked = state.effectsReduced;
  reducedInput.addEventListener('change', () => {
    actions.setReducedEffects(reducedInput.checked);
    document.querySelectorAll('.reduced-toggle').forEach((input) => {
      input.checked = state.effectsReduced;
    });
    document.body.classList.toggle('reduced-effects', state.effectsReduced);
  });
  reduced.append(reducedInput, document.createTextNode(' Efeitos visuais reduzidos'));
  tests.append(reduced);
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent =
    'Volumes (B): cápsula e aro da nave em verde, perigos em laranja, arcos ativos em amarelo, corações em rosa. As caixas em profundidade são os metadados originais do layout.';
  tests.append(note);
  body.append(tests);

  function toggle() {
    panel.classList.toggle('collapsed');
    foldBtn.textContent = panel.classList.contains('collapsed') ? 'Abrir' : 'Recolher';
  }
  foldBtn.addEventListener('click', toggle);
  document.addEventListener('rts:panel', toggle);
  document.body.append(panel);

  let session = null;
  function bind(current) {
    session = current;
  }

  function paint() {
    if (panel.classList.contains('collapsed')) return;
    if (state.mode === 'preview') {
      const frame = 1 + 24 * state.time;
      status.textContent = `Prévia Blender${state.paused ? ' · pausa' : ''} · t ${state.time.toFixed(2)} s · quadro ${frame.toFixed(0)}`;
    } else if (session) {
      const sim = session.sim;
      status.textContent = `Partida · ${PHASES[session.phase] || session.phase} · t ${sim.time.toFixed(2)} s · cargas ${session.ledger.charges} · histórico ${session.history.length}`;
    }
    const paused = state.mode === 'preview' ? state.paused : session?.phase === 'paused';
    pauseBtn.textContent = paused ? 'Retomar' : 'Pausar';
    gameBtn.classList.toggle('active', state.mode === 'game');
    previewBtn.classList.toggle('active', state.mode === 'preview');
    collisionBtn.classList.toggle('active', state.showColliders);
    auto.checked = state.pulleyAuto;
    if (state.pulleyAuto && document.activeElement !== pulleySlider.input) {
      pulleySlider.input.value = String(state.pulleyAngle);
      pulleySlider.paint();
    }
  }

  return { paint, toggle, bind };
}
