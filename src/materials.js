import * as THREE from 'three';

const HAZE_FAR = new THREE.Color().setRGB(0.17, 0.13, 0.29);
const FOG_EMISSION = new THREE.Color().setRGB(0.14, 0.115, 0.28);

/**
 * Ganho aplicado sobre a força de emissão do Cycles.
 * O valor do Blender não ilumina o Three.js na mesma escala; a superfície
 * da lua e das descargas foi ajustada para o render de referência.
 */
export const MOON_EMISSION_GAIN = 4.6;
export const DRIVEN_EMISSION_GAIN = 0.72;

const PROFILES = {
  NDV_MAT_00: { color: [1, 0.31, 0.025], metal: 0.1, rough: 0.4, emissionBase: 3.2, driven: true },
  NDV_MAT_01: { color: [0.033, 0.034, 0.09], metal: 0, rough: 0.85, haze: true },
  NDV_MAT_02: { color: [0.043, 0.042, 0.11], metal: 0, rough: 0.85, haze: true },
  NDV_MAT_03: { color: [0.052, 0.05, 0.13], metal: 0, rough: 0.85, haze: true },
  NDV_MAT_04: { color: [0.027, 0.028, 0.075], metal: 0, rough: 0.85, haze: true },
  NDV_MAT_05: { color: [0.016, 0.021, 0.046], metal: 0, rough: 0.9, haze: true },
  NDV_MAT_06: { color: [0.022, 0.025, 0.06], metal: 0, rough: 0.9, haze: true },
  NDV_MAT_07: { color: [0.045, 0.044, 0.09], metal: 0, rough: 0.9, haze: true },
  NDV_MAT_08: { color: [0.03, 0.032, 0.07], metal: 0, rough: 0.9, haze: true },
  NDV_MAT_09: { color: [0.12, 0.14, 0.28], metal: 0.18, rough: 0.23, haze: true },
  NDV_MAT_10: { color: [0.25, 0.25, 0.43], metal: 0.18, rough: 0.23, haze: true },
  NDV_MAT_11: { color: [0.39, 0.4, 0.59], metal: 0.18, rough: 0.23, haze: true },
  NDV_MAT_12: { color: [0.08, 0.1, 0.2], metal: 0.18, rough: 0.23, haze: true },
  NDV_MAT_13: { color: [1, 0.44, 0.1], metal: 0, rough: 0.25, emissionBase: 5, driven: true },
  NDV_MAT_14: { color: [0.42, 0.36, 0.57], metal: 0, rough: 1, emissionBase: 0.5, moon: true },
  NDV_MAT_15: { color: [0.56, 0.49, 0.69], metal: 0, rough: 1, emissionBase: 0.5, moon: true },
  NDV_MAT_16: { color: [0.66, 0.59, 0.76], metal: 0, rough: 1, emissionBase: 0.5, moon: true },
  NDV_MAT_17: { color: [0.33, 0.3, 0.46], metal: 0, rough: 1, emissionBase: 0.5, moon: true },
  NDV_MAT_18: { color: [0.23, 0.12, 0.07], metal: 0.65, rough: 0.4, haze: true },
  NDV_MAT_19: { color: [0.065, 0.05, 0.12], metal: 0, rough: 1, haze: true },
  NDV_MAT_20: { color: [0.09, 0.065, 0.15], metal: 0, rough: 1, haze: true },
  NDV_MAT_21: { color: [0.11, 0.085, 0.18], metal: 0, rough: 1, haze: true }
};

export const drivenMaterials = [];

function installHaze(material, near) {
  const hazeNear = new THREE.Color().setRGB(...near);
  material.customProgramCacheKey = () => 'ndv-haze-v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHazeNear = { value: hazeNear };
    shader.uniforms.uHazeFar = { value: HAZE_FAR };
    shader.uniforms.uFogEm = { value: FOG_EMISSION };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNdVWorld;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvNdVWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uHazeNear;\nuniform vec3 uHazeFar;\nuniform vec3 uFogEm;\nvarying vec3 vNdVWorld;'
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float ndvDepth = clamp((-vNdVWorld.z - 6.0) / 114.0, 0.0, 1.0) * 0.83;
        diffuseColor.rgb = mix(uHazeNear, uHazeFar, ndvDepth) * (1.0 - ndvDepth);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float ndvFog = clamp((-vNdVWorld.z - 6.0) / 114.0, 0.0, 1.0) * 0.83;
        totalEmissiveRadiance += uFogEm * 0.65 * ndvFog;`
      );
  };
}

export function createSceneMaterial(name) {
  const profile = PROFILES[name];
  if (!profile) throw new Error(`Material do cenário sem perfil: ${name}`);
  const emissive = profile.emissionBase ? profile.color : [0, 0, 0];
  const material = new THREE.MeshStandardMaterial({
    name,
    color: new THREE.Color().setRGB(...profile.color),
    metalness: profile.metal,
    roughness: profile.rough,
    emissive: new THREE.Color().setRGB(...emissive),
    emissiveIntensity: profile.emissionBase
      ? profile.emissionBase * (profile.moon ? MOON_EMISSION_GAIN : DRIVEN_EMISSION_GAIN)
      : 0,
    flatShading: true,
    side: THREE.DoubleSide
  });
  material.userData.emissionBase = profile.emissionBase || 0;
  material.userData.driven = Boolean(profile.driven);
  material.userData.moon = Boolean(profile.moon);
  if (profile.haze) installHaze(material, profile.color);
  if (profile.driven || profile.moon) drivenMaterials.push(material);
  return material;
}

export function applyAmberLight(amount) {
  for (const material of drivenMaterials) {
    const base = material.userData.emissionBase;
    if (material.userData.driven) material.emissiveIntensity = base * amount * DRIVEN_EMISSION_GAIN;
    if (material.userData.moon) material.emissiveIntensity = base * MOON_EMISSION_GAIN;
  }
}

export function createSkyMaterial() {
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: {},
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      varying vec3 vWorld;
      void main() {
        float height = clamp((vWorld.y + 5.0) / 135.0, 0.0, 1.0);
        vec3 low = vec3(0.09, 0.065, 0.19);
        vec3 high = vec3(0.009, 0.013, 0.048);
        vec3 color = mix(low, high, height) * 0.65;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  return material;
}
