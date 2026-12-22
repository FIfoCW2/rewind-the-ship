import * as THREE from 'three';
import { CAMERA_POSITION, CAMERA_TARGET, FOV_Y_DEG, REFERENCE_ASPECT } from './coordinates.js';

export function createCameraRig() {
  const camera = new THREE.PerspectiveCamera(FOV_Y_DEG, REFERENCE_ASPECT, 0.1, 800);
  camera.name = 'CAM • Side-scroller 2.5D';
  const target = new THREE.Vector3();

  /** `fovScale` abre o campo vertical em volta da lente do Blender (1 = lente original). */
  function update(travel, fovScale = 1) {
    camera.position.set(CAMERA_POSITION.x + travel, CAMERA_POSITION.y, CAMERA_POSITION.z);
    target.set(CAMERA_TARGET.x + travel, CAMERA_TARGET.y, CAMERA_TARGET.z);
    camera.lookAt(target);
    const fov = FOV_Y_DEG * fovScale;
    if (camera.fov !== fov || camera.aspect !== REFERENCE_ASPECT) {
      camera.aspect = REFERENCE_ASPECT;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  return { camera, update };
}
