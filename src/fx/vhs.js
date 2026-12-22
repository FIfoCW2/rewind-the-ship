import * as THREE from 'three';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/** Fita VHS no espaço da tela, depois do tone mapping e da conversão sRGB do OutputPass. */
const TapeShader = {
  name: 'RewindTapeShader',
  uniforms: {
    tDiffuse: { value: null },
    uAmount: { value: 0 },
    uReduced: { value: 0 },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1280, 720) }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uAmount;
    uniform float uReduced;
    uniform float uTime;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      float a = clamp(uAmount, 0.0, 1.0);
      float wild = a * (1.0 - uReduced);
      vec2 uv = vUv;

      float bandY = 1.0 - fract(uTime * 0.37);
      float band = 1.0 - smoothstep(0.0, 0.06, abs(uv.y - bandY));
      float thinY = 1.0 - fract(uTime * 0.61 + 0.43);
      float thin = 1.0 - smoothstep(0.0, 0.012, abs(uv.y - thinY));
      float line = floor(uv.y * uResolution.y * 0.5);
      float jitter = hash(vec2(line, floor(uTime * 30.0))) - 0.5;
      float head = smoothstep(0.04, 0.0, vUv.y);

      float wave = sin(uv.y * 24.0 + uTime * 7.0) * 0.002 + sin(uv.y * 3.0 - uTime * 2.3) * 0.0025;
      uv.x += wild * (wave + jitter * (0.016 * band + 0.03 * thin + 0.05 * head));

      float shift = (0.0022 + 0.0045 * band) * a + 0.0015 * wild;
      vec3 color;
      color.r = texture2D(tDiffuse, vec2(uv.x + shift, uv.y)).r;
      color.g = texture2D(tDiffuse, uv).g;
      color.b = texture2D(tDiffuse, vec2(uv.x - shift, uv.y)).b;

      float luma = dot(color, vec3(0.299, 0.587, 0.114));
      color = mix(color, vec3(luma) * vec3(1.06, 0.95, 1.1), 0.3 * a);

      float scan = 0.5 + 0.5 * cos(vUv.y * uResolution.y * 3.14159265);
      color *= 1.0 - 0.2 * a * scan;

      float n = hash(vUv * uResolution + fract(uTime * 13.0) * 100.0);
      color += (n - 0.5) * 0.14 * wild;
      float snow = step(0.55, hash(vec2(floor(vUv.x * 480.0), floor(uTime * 40.0) + line)));
      color += vec3(band * 0.1 + thin * 0.25) * wild * snow;
      color = mix(color, vec3(n), head * 0.55 * wild);

      vec2 d = vUv - 0.5;
      color *= 1.0 - (0.28 + a * 0.45) * dot(d, d);
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }
  `
};

export function createVhs(renderer, scene, camera, quality = 'balanced') {
  const size = renderer.getSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
    type: THREE.HalfFloatType,
    samples: quality === 'cinematic' ? 4 : 0
  });
  const composer = new EffectComposer(renderer, target);
  const trails = new AfterimagePass(0);
  const tape = new ShaderPass(TapeShader);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(trails);
  const bloom = new UnrealBloomPass(new THREE.Vector2(640, 360), quality === 'cinematic' ? 0.65 : 0.42, 0.65, 0.95);
  bloom.enabled = quality !== 'low';
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(tape);

  let amount = 0;
  let goal = 0;
  let baseline = 0;
  let time = 0;
  let wasActive = false;

  function setSize(width, height, ratio) {
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    tape.uniforms.uResolution.value.set(width * ratio, height * ratio);
  }

  /** Sobe rápido no acionamento e some devagar quando o voo é retomado. */
  function render(dt, { reduced = false } = {}) {
    const wanted = Math.max(goal, baseline);
    const rate = wanted > amount ? 9 : 1.8;
    amount += (wanted - amount) * (1 - Math.exp(-dt * rate));
    if (Math.abs(wanted - amount) < 0.002) amount = wanted;
    time += dt;
    if (amount < 0.004 && (quality === 'low' || reduced)) {
      wasActive = false;
      renderer.render(scene, camera);
      return;
    }
    tape.uniforms.uAmount.value = amount * (reduced ? 0.45 : 1);
    tape.uniforms.uReduced.value = reduced ? 1 : 0;
    tape.uniforms.uTime.value = time;
    trails.enabled = !reduced && amount >= 0.004;
    bloom.enabled = quality !== 'low' && !reduced;
    // Rastros curtos: com mais persistência a câmera rebobinando borra a nave.
    trails.uniforms.damp.value = wasActive ? 0.58 * Math.min(1, amount) : 0;
    wasActive = true;
    composer.render(dt);
  }

  return {
    setSize,
    render,
    trigger() {
      goal = 1;
    },
    release() {
      goal = 0;
    },
    setBaseline(value) {
      baseline = value;
    },
    get amount() {
      return amount;
    }
  };
}
