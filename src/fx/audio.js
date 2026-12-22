const MUTE_KEY = 'rts-muted';
const VOLUME = 0.55;

/** Sons sintetizados em WebAudio. O contexto só nasce no primeiro gesto do jogador. */
export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let muted = readMuted();
  let lastKnobTick = 0;
  const played = {};

  function readMuted() {
    try {
      return localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  }

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    ctx = new Context();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    master = ctx.createGain();
    master.gain.value = muted ? 0 : VOLUME;
    master.connect(limiter).connect(ctx.destination);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  function envelope(gain, t0, attack, duration, peak) {
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  }

  function tone({ type = 'sine', from, to = from, start = 0, duration, gain = 0.2, attack = 0.006 }) {
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t0 + duration);
    const amp = ctx.createGain();
    envelope(amp, t0, attack, duration, gain);
    osc.connect(amp).connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  function noise({ start = 0, duration, gain = 0.2, filter = 'lowpass', from = 2000, to = from, q = 0.7 }) {
    const t0 = ctx.currentTime + start;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const shape = ctx.createBiquadFilter();
    shape.type = filter;
    shape.Q.value = q;
    shape.frequency.setValueAtTime(from, t0);
    if (to !== from) shape.frequency.exponentialRampToValueAtTime(to, t0 + duration);
    const amp = ctx.createGain();
    envelope(amp, t0, 0.004, duration, gain);
    source.connect(shape).connect(amp).connect(master);
    source.start(t0, Math.random() * 0.5);
    source.stop(t0 + duration + 0.05);
  }

  function sound(name, make) {
    return (...args) => {
      if (!ctx || ctx.state === 'closed') return;
      played[name] = (played[name] || 0) + 1;
      if (muted) return;
      make(...args);
    };
  }

  /** Fita voltando: clique mecânico, chiado agudo subindo com oscilação e ruído de fita. */
  function tapeRewind(duration = 1) {
    noise({ duration: 0.06, gain: 0.35, filter: 'bandpass', from: 900, q: 1.2 });
    tone({ type: 'square', from: 120, to: 70, duration: 0.07, gain: 0.12 });
    const t0 = ctx.currentTime + 0.04;
    const whine = ctx.createOscillator();
    whine.type = 'sawtooth';
    whine.frequency.setValueAtTime(220, t0);
    whine.frequency.exponentialRampToValueAtTime(1700, t0 + duration * 0.85);
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 23;
    const depth = ctx.createGain();
    depth.gain.value = 40;
    wobble.connect(depth).connect(whine.frequency);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 2.5;
    band.frequency.setValueAtTime(600, t0);
    band.frequency.exponentialRampToValueAtTime(3200, t0 + duration);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(0.12, t0 + 0.08);
    amp.gain.setValueAtTime(0.12, t0 + duration * 0.8);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    whine.connect(band).connect(amp).connect(master);
    whine.start(t0);
    wobble.start(t0);
    whine.stop(t0 + duration + 0.1);
    wobble.stop(t0 + duration + 0.1);
    noise({ start: 0.04, duration, gain: 0.07, filter: 'highpass', from: 3000 });
  }

  /** Ampulheta girando: um sopro por meia volta, mais rápido no meio do giro, e um sino quando ela pousa. */
  function hourglassSpin(duration = 1) {
    const length = Math.max(0.2, duration);
    const t0 = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 2.2;
    band.frequency.setValueAtTime(500, t0);
    band.frequency.exponentialRampToValueAtTime(2400, t0 + length);
    const swirl = ctx.createGain();
    swirl.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.frequency.setValueAtTime(1, t0);
    lfo.frequency.linearRampToValueAtTime(5.25 / length, t0 + length / 2);
    lfo.frequency.linearRampToValueAtTime(1.5, t0 + length);
    const depth = ctx.createGain();
    depth.gain.value = 1;
    lfo.connect(depth).connect(swirl.gain);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(0.14, t0 + length * 0.5);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + length + 0.05);
    source.connect(band).connect(swirl).connect(amp).connect(master);
    source.start(t0, Math.random() * 0.5);
    lfo.start(t0);
    source.stop(t0 + length + 0.1);
    lfo.stop(t0 + length + 0.1);
    tone({ type: 'triangle', from: 220, to: 880, duration: length, gain: 0.05, attack: length * 0.7 });
    tone({ type: 'sine', from: 1568, start: length * 0.94, duration: 0.6, gain: 0.1 });
    tone({ type: 'sine', from: 2349, start: length * 0.94, duration: 0.45, gain: 0.05 });
  }

  return {
    unlock,
    get muted() {
      return muted;
    },
    setMuted(value) {
      muted = Boolean(value);
      if (master) master.gain.value = muted ? 0 : VOLUME;
      try {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      } catch {
        // Sem armazenamento local, a escolha vale só nesta sessão.
      }
      return !muted;
    },
    heart: sound('heart', () => {
      tone({ type: 'triangle', from: 660, duration: 0.12, gain: 0.18 });
      tone({ type: 'triangle', from: 990, start: 0.08, duration: 0.2, gain: 0.16 });
      tone({ type: 'sine', from: 1320, start: 0.16, duration: 0.35, gain: 0.1 });
    }),
    hit: sound('hit', () => {
      noise({ duration: 0.45, gain: 0.5, from: 1800, to: 120 });
      tone({ type: 'sine', from: 140, to: 40, duration: 0.5, gain: 0.5 });
    }),
    shot: sound('shot', () => {
      tone({ type: 'square', from: 900, to: 260, duration: 0.09, gain: 0.03 });
    }),
    sonar: sound('sonar', () => {
      tone({ type: 'sine', from: 420, to: 220, duration: 0.12, gain: 0.08 });
      [0, 0.13, 0.26].forEach((start, i) => tone({ type: 'sine', from: 1480, to: 1180, start, duration: 0.32, gain: 0.13 * 0.5 ** i }));
    }),
    rock: sound('rock', () => {
      noise({ duration: 0.38, gain: 0.32, from: 2600, to: 180 });
      tone({ type: 'triangle', from: 170, to: 48, duration: 0.32, gain: 0.26 });
      noise({ start: 0.05, duration: 0.25, gain: 0.08, filter: 'highpass', from: 4000 });
    }),
    boost: sound('boost', (on = true) => {
      if (on) {
        noise({ duration: 0.6, gain: 0.14, filter: 'bandpass', from: 260, to: 1900, q: 0.8 });
        tone({ type: 'sawtooth', from: 70, to: 150, duration: 0.45, gain: 0.035, attack: 0.08 });
      } else {
        noise({ duration: 0.4, gain: 0.07, filter: 'bandpass', from: 1500, to: 300, q: 0.8 });
      }
    }),
    windup: sound('windup', hourglassSpin),
    rewind: sound('rewind', tapeRewind),
    play: sound('play', () => {
      noise({ duration: 0.05, gain: 0.25, filter: 'bandpass', from: 700, q: 1.5 });
      tone({ type: 'sine', from: 440, to: 660, duration: 0.15, gain: 0.08 });
    }),
    denied: sound('denied', () => {
      tone({ type: 'square', from: 120, duration: 0.16, gain: 0.08 });
    }),
    tick: sound('tick', (ratio = 1) => {
      tone({ type: 'sine', from: 700 + (1 - ratio) * 500, duration: 0.05, gain: 0.07 });
    }),
    knobTick: sound('knob', () => {
      const now = ctx.currentTime;
      if (now - lastKnobTick < 0.04) return;
      lastKnobTick = now;
      noise({ duration: 0.018, gain: 0.12, filter: 'bandpass', from: 2400, q: 4 });
    }),
    gameOver: sound('gameover', () => {
      tone({ type: 'triangle', from: 392, to: 196, duration: 0.6, gain: 0.16 });
      tone({ type: 'triangle', from: 294, to: 147, start: 0.25, duration: 0.8, gain: 0.14 });
    }),
    victory: sound('victory', () => {
      [523, 659, 784, 1047].forEach((from, i) => tone({ type: 'triangle', from, start: i * 0.11, duration: 0.4, gain: 0.14 }));
    }),
    stats: () => ({ state: ctx ? ctx.state : 'sem-contexto', muted, played: { ...played } })
  };
}
