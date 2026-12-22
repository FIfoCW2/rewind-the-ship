import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

/**
 * Energias do Blender (watts / W/m²) não são a mesma unidade do Three.js.
 * Estes valores foram escolhidos para a leitura do render 1280×720:
 * dunas legíveis, nave destacada e descargas sem estourar o quadro.
 */
const SUN_LUX = 1.7;
const FILL_NITS = 2.4;
const RIM_NITS = 3.2;
const SHIP_NITS = 7.5;
const AMBER_CANDELA = 22;

export function createLighting(scene) {
  RectAreaLightUniformsLib.init();

  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.16);
  hemi.color.setRGB(0.22, 0.24, 0.48);
  hemi.groundColor.setRGB(0.04, 0.025, 0.07);
  hemi.name = 'Ceu • hemisfério';
  scene.add(hemi);

  const ray = new THREE.Vector3(0.507, -0.814, -0.285).normalize();
  const sun = new THREE.DirectionalLight(0xffffff, SUN_LUX);
  sun.name = 'Lua • luz principal';
  sun.color.setRGB(0.6, 0.63, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 220;
  sun.shadow.camera.left = -55;
  sun.shadow.camera.right = 55;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -20;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.RectAreaLight(0xffffff, FILL_NITS, 35, 35);
  fill.name = 'Preenchimento azul';
  fill.color.setRGB(0.42, 0.58, 1);
  fill.position.set(0, 24, 28);
  fill.lookAt(0, 3, -6);
  scene.add(fill);

  const rim = new THREE.RectAreaLight(0xffffff, RIM_NITS, 30, 30);
  rim.name = 'Recorte violeta';
  rim.color.setRGB(0.67, 0.43, 1);
  rim.position.set(15, 35, -20);
  rim.lookAt(0, 5, 0);
  scene.add(rim);

  const shipLight = new THREE.RectAreaLight(0xffffff, SHIP_NITS, 10, 10);
  shipLight.name = 'Nave • leitura da silhueta';
  shipLight.color.setRGB(0.76, 0.85, 1);
  scene.add(shipLight);

  const amberX = [-19, -2, 18];
  const ambers = amberX.map((x) => {
    const light = new THREE.PointLight(0xffffff, AMBER_CANDELA, 16, 2);
    light.name = `Ambar • ${x}`;
    light.color.setRGB(1, 0.29, 0.045);
    light.position.set(x, -1.4, -1);
    scene.add(light);
    return light;
  });

  const engine = new THREE.PointLight(0x40dcff, 18, 10, 2);
  engine.name = 'Propulsor ciano';
  scene.add(engine);

  /** `shipAt` é a posição real da nave na partida; sem ela, a luz segue o avanço da prévia. */
  function update(travel, amberAmount, shipAt = null) {
    sun.position.set(-ray.x * 90 + travel, -ray.y * 90, -ray.z * 90);
    sun.target.position.set(travel, 5, -4);
    const x = shipAt ? shipAt.x : -16 + travel;
    const y = shipAt ? shipAt.y : 8;
    shipLight.position.set(x - 1, y + 8, 8);
    shipLight.lookAt(x, y, 0);
    fill.position.x = travel;
    rim.position.x = travel + 15;
    ambers.forEach((light, i) => {
      light.position.x = Math.floor((travel - 16) / 24) * 24 + (i - 1) * 24;
      light.intensity = AMBER_CANDELA * amberAmount;
    });
    engine.position.set(x - 4.3, y, 1.2);
  }

  return { update, sun, shipLight };
}
