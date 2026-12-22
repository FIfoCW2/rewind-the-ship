import * as THREE from 'three';

const rad = THREE.MathUtils.degToRad;
const clamp = THREE.MathUtils.clamp;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const NEG_Z = new THREE.Vector3(0, 0, -1);

/** Restore the original flat colors/PBR finish from the sidecar, if desired. */
export function applyLibelulaMaterials(model, metadata) {
  const profiles = new Map(metadata.material_profiles.map(p => [p.name, p]));
  const cache = new Map();
  const convert = material => {
    if (!material || !profiles.has(material.name)) return material;
    if (cache.has(material.name)) return cache.get(material.name);
    const p = profiles.get(material.name);
    const result = new THREE.MeshStandardMaterial({
      name: p.name,
      color: new THREE.Color().setRGB(...p.color_linear),
      metalness: p.metalness,
      roughness: p.roughness,
      emissive: new THREE.Color().setRGB(...p.emissive_linear),
      emissiveIntensity: p.emissiveIntensity,
      transparent: p.opacity < 1,
      opacity: p.opacity,
      depthWrite: p.opacity >= 1,
      flatShading: true,
      side: THREE.DoubleSide
    });
    cache.set(material.name, result);
    return result;
  };
  model.traverse(o => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
    o.castShadow = true;
    o.receiveShadow = true;
  });
}

/**
 * Reconstruct rigid pivots lost by OBJ, preserving the loaded rest pose.
 * model: the Group returned by OBJLoader. metadata: libelula-rig.json.
 * Axes: forward +X, up +Y, left +Z; units: meters.
 * No physics simulation; this controller is for visible motion and posing.
 */
export function createLibelulaController(model, metadata, { restoreMaterials = true } = {}) {
  if (model.userData.libelulaControllerBound) throw new Error('Este modelo já possui controlador Libelula.');
  const sourceMeshes = new Map();
  for (const part of metadata.parts) {
    const mesh = model.getObjectByName(part.name);
    if (!mesh) throw new Error(`Peça OBJ ausente: ${part.name}. Preserve os nomes ao importar.`);
    sourceMeshes.set(part.name, mesh);
  }
  if (restoreMaterials) applyLibelulaMaterials(model, metadata);
  const nodes = new Map();
  const definitions = new Map(metadata.nodes.map(n => [n.name, n]));
  const restPositions = new Map();
  model.updateMatrixWorld(true);
  for (const def of metadata.nodes) {
    const group = new THREE.Group();
    group.name = `CTRL_${def.name}`;
    const parent = def.parent ? nodes.get(def.parent) : model;
    if (!parent) throw new Error(`Pai ausente: ${def.parent}`);
    const parentPivot = def.parent ? definitions.get(def.parent).pivot : [0, 0, 0];
    group.position.fromArray(def.pivot).sub(new THREE.Vector3().fromArray(parentPivot));
    parent.add(group);
    nodes.set(def.name, group);
    restPositions.set(def.name, group.position.clone());
    model.updateMatrixWorld(true);
    for (const meshName of def.meshes) group.attach(sourceMeshes.get(meshName));
  }
  model.userData.libelulaControllerBound = true;
  const initialPosition = model.position.clone();
  const initialQuaternion = model.quaternion.clone();
  const initialScale = model.scale.clone();
  const wingOffsets = new Map(metadata.wings.map(w => [w.node, { flapDegrees: 0, sweepDegrees: 0 }]));
  const state = { phase: 0, pulleyAngle: 0, flapDegrees: 0, sweepDegrees: 0, diagonalDegrees: 0, fold: 0 };

  function applyWings() {
    for (const wing of metadata.wings) {
      const offset = wingOffsets.get(wing.node);
      const flap = clamp(state.flapDegrees + state.diagonalDegrees + state.fold * 65 + offset.flapDegrees, -70, 85);
      const sweep = clamp(state.sweepDegrees + state.diagonalDegrees * .65 + offset.sweepDegrees, -70, 70);
      const qSweep = new THREE.Quaternion().setFromAxisAngle(Y, rad(-wing.side_sign * sweep));
      const qFlap = new THREE.Quaternion().setFromAxisAngle(X, rad(wing.side_sign * flap));
      nodes.get(wing.node).quaternion.copy(qSweep).multiply(qFlap);
    }
  }
  function setWings({ flapDegrees = 0, sweepDegrees = 0, diagonalDegrees = 0, fold = 0 } = {}) {
    Object.assign(state, { flapDegrees, sweepDegrees, diagonalDegrees, fold: clamp(fold, 0, 1) });
    applyWings();
  }
  function setWing(name, { flapDegrees = 0, sweepDegrees = 0 } = {}) {
    if (!wingOffsets.has(name)) throw new Error(`Asa desconhecida: ${name}`);
    wingOffsets.set(name, { flapDegrees, sweepDegrees });
    applyWings();
  }
  function setPulleyRotation(angleRadians) {
    state.pulleyAngle = angleRadians;
    for (const name of metadata.pulleys) nodes.get(name).quaternion.setFromAxisAngle(NEG_Z, angleRadians);
  }
  function setHourglass({ height = 0, flipDegrees = 0, swayDegrees = 0 } = {}) {
    const h = metadata.hourglass;
    const heightNode = nodes.get(h.height_node);
    heightNode.position.copy(restPositions.get(h.height_node));
    heightNode.position.y += clamp(height, -h.height_limit_m, h.height_limit_m);
    nodes.get(h.sway_node).quaternion.setFromAxisAngle(NEG_Z, rad(clamp(swayDegrees, -h.sway_limit_deg, h.sway_limit_deg)));
    nodes.get(h.flip_node).quaternion.setFromAxisAngle(X, rad(flipDegrees));
  }
  function setPropulsion(power = .65) {
    nodes.get(metadata.jet.node).scale.x = clamp(power, ...metadata.jet.range) / metadata.jet.rest_power;
  }
  function setAttitude({ pitchDegrees = 0, rollDegrees = 0, yawDegrees = 0 } = {}) {
    nodes.get('Flight').rotation.set(rad(rollDegrees), rad(yawDegrees), rad(pitchDegrees), 'YXZ');
  }
  function setRingAttitude({ pitchDegrees = 0, rollDegrees = 0, yawDegrees = 0 } = {}) {
    nodes.get('Ring').rotation.set(rad(rollDegrees), rad(yawDegrees), rad(pitchDegrees), 'YXZ');
  }
  function advance({ forward = 0, vertical = 0, diagonal = 0 } = {}) {
    const offset = new THREE.Vector3(forward + diagonal / Math.SQRT2, vertical + diagonal / Math.SQRT2, 0);
    offset.applyQuaternion(model.quaternion);
    model.position.add(offset);
  }
  function update(deltaSeconds, {
    flapFrequency = 2, flapAmplitude = 22, flapOffset = 0,
    sweepDegrees = 0, diagonalWingDegrees = 0, fold = 0,
    pulleyRpm = 10, power = .65, move = false,
    forwardSpeed = 0, verticalSpeed = 0, diagonalSpeed = 0
  } = {}) {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) throw new Error('deltaSeconds deve ser finito e não negativo.');
    state.phase = (state.phase + deltaSeconds * flapFrequency * Math.PI * 2) % (Math.PI * 2);
    setWings({ flapDegrees: flapOffset + Math.sin(state.phase) * flapAmplitude, sweepDegrees, diagonalDegrees: diagonalWingDegrees, fold });
    setPulleyRotation(state.pulleyAngle + deltaSeconds * pulleyRpm * Math.PI * 2 / 60);
    setPropulsion(power);
    if (move) advance({ forward: forwardSpeed * deltaSeconds, vertical: verticalSpeed * deltaSeconds, diagonal: diagonalSpeed * deltaSeconds });
  }
  function reset() {
    model.position.copy(initialPosition);model.quaternion.copy(initialQuaternion);model.scale.copy(initialScale);
    for (const [name, node] of nodes) {
      node.position.copy(restPositions.get(name));node.quaternion.identity();node.scale.set(1, 1, 1);
    }
    for (const name of wingOffsets.keys()) wingOffsets.set(name, { flapDegrees: 0, sweepDegrees: 0 });
    state.phase = 0;setWings();setPulleyRotation(0);setHourglass();setPropulsion();
    model.updateMatrixWorld(true);
  }
  return { root: model, nodes, setWings, setWing, setPulleyRotation, setHourglass, setPropulsion, setAttitude, setRingAttitude, advance, update, reset };
}
