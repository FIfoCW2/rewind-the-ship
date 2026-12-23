import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRewindCinematic } from '../src/rewindCinematic.js';
const elements = [];
const previousDocument = globalThis.document;
globalThis.document = { createElement: () => ({ style: {}, setAttribute() {} }) };
try {
  const stage = { append: element => elements.push(element), classList: { toggle() {} } };
  const camera = new THREE.PerspectiveCamera(26.5, 16 / 9, .1, 800);
  camera.position.set(0, 17, 78); camera.lookAt(0, 8, -7);
  const model = new THREE.Group(), hourglass = new THREE.Object3D();
  hourglass.position.set(12, 8, 0); model.add(hourglass);
  const ship = { model, controls: { nodes: new Map([['Hourglass_Flip', hourglass]]) } };
  const cinematic = createRewindCinematic(stage, camera);
  cinematic.update({ phase: 'winding', progress: .6, ship, reduced: false });
  const position = hourglass.getWorldPosition(new THREE.Vector3());
  const aim = position.clone().sub(camera.position).normalize();
  assert.ok(camera.getWorldDirection(new THREE.Vector3()).dot(aim) > .99999, 'look towards the hourglass, not away');
  assert.ok(camera.position.distanceTo(position) < 8, 'move in for the close-up');
  const projected = position.clone().project(camera);
  assert.ok(Math.abs(projected.x) < 1e-6 && Math.abs(projected.y) < 1e-6, 'frame the real hourglass at screen center');
  assert.ok(Number(elements[0].style.opacity) > .8, 'darken the surroundings');
  cinematic.update({ phase: 'playing', progress: 0, ship, reduced: false });
  assert.equal(elements[0].style.opacity, '0', 'clear dimming after recovery');
  assert.equal(elements[1].textContent, '', 'clear cinematic caption');
  console.log('PASS camera: correct aim, centered real rig, close-up, dimming and cleanup');
} finally { globalThis.document = previousDocument; }
