import * as THREE from 'three';

/** Blender (x, y, z) → Three.js (x, z, −y). */
export function blenderToThree(x, y, z, target = new THREE.Vector3()) {
  return target.set(x, z, -y);
}

/**
 * Lente de 43 mm no sensor padrão do Blender (36 × 24 mm, sensor fit AUTO).
 * A imagem 16:9 é mais larga que o sensor, então o encaixe é horizontal.
 * O campo vertical é o que a PerspectiveCamera do Three.js recebe.
 */
export const REFERENCE_ASPECT = 16 / 9;
export const LENS_MM = 43;
export const SENSOR_WIDTH_MM = 36;

export const FOV_X = 2 * Math.atan(SENSOR_WIDTH_MM / (2 * LENS_MM));
export const FOV_Y = 2 * Math.atan(Math.tan(FOV_X / 2) / REFERENCE_ASPECT);
export const FOV_Y_DEG = THREE.MathUtils.radToDeg(FOV_Y);

/** Câmera do layout, já convertida. */
export const CAMERA_POSITION = Object.freeze({ x: 0, y: 17, z: 78 });
export const CAMERA_TARGET = Object.freeze({ x: 0, y: 8, z: -7 });

/**
 * O OBJ da nave saiu com origem deslocada: (x, z − 3,6, −y).
 * Com o armature em (−16, 0, 4,1) e escala 1,1, a origem do OBJ fica em Y = 4,1 + 3,6 × 1,1.
 */
export const SHIP_SCALE = 1.1;
export const SHIP_ARM_X = -16;
export const SHIP_ARM_Z = 4.1;
export const OBJ_Z_SHIFT = 3.6;
export const SHIP_BASE_Y = SHIP_ARM_Z + OBJ_Z_SHIFT * SHIP_SCALE;
