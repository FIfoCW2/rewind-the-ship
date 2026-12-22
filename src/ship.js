import { compactMaterialGroups } from './optimize.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { createLibelulaController } from './libelula-controller.js';
import { SHIP_BASE_Y, SHIP_SCALE } from './coordinates.js';
import { assetUrl } from './paths.js';

const BASE = assetUrl('assets/libelula/');

export async function loadShip() {
  const materials = await new MTLLoader().setPath(BASE).loadAsync('libelula.mtl');
  materials.preload();
  let model;
  try {
    model = await new OBJLoader().setMaterials(materials).setPath(BASE).loadAsync('libelula.obj');
  } catch (error) {
    throw new Error(`Falha ao carregar libelula.obj. ${error?.message || error}`);
  }
  const response = await fetch(`${BASE}libelula-rig.json`);
  if (!response.ok) throw new Error('Não foi possível carregar libelula-rig.json.');
  const metadata = await response.json();
  model.scale.setScalar(SHIP_SCALE);
  model.position.set(-16, SHIP_BASE_Y, 0);
  const controls = createLibelulaController(model, metadata);
  compactMaterialGroups(model);
  const missing = metadata.parts.filter((part) => !model.getObjectByName(part.name));
  if (missing.length) {
    throw new Error(`Peças da nave ausentes após o rig: ${missing.map((part) => part.name).join(', ')}.`);
  }
  return { model, controls, metadata };
}
