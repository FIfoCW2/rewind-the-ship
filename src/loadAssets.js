import { compactMaterialGroups } from './optimize.js';
import * as THREE from 'three';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { createSceneMaterial } from './materials.js';
import { assetUrl } from './paths.js';

const SCENE_BASE = assetUrl('assets/noite/');

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Não foi possível ler ${url} (HTTP ${response.status}).`);
  return response.json();
}

export async function loadScenario(onProgress) {
  const [layout, catalog] = await Promise.all([
    fetchJson(assetUrl('data/layout.json')),
    fetchJson(assetUrl('data/catalogo-assets.json'))
  ]);
  const assetIds = catalog.assets.map((asset) => asset.id);
  if (assetIds.length !== 22) {
    throw new Error(`O catálogo deveria ter 22 assets e tem ${assetIds.length}.`);
  }
  if (layout.instances.length !== 216) {
    throw new Error(`O layout deveria ter 216 instâncias e tem ${layout.instances.length}.`);
  }

  const materials = new Map();
  const mtl = await new MTLLoader().setPath(SCENE_BASE).loadAsync('noite-de-vidro.mtl');
  mtl.preload();
  const names = Object.keys(mtl.materials);
  if (names.length !== 22) {
    throw new Error(`O MTL compartilhado deveria ter 22 materiais e tem ${names.length}.`);
  }
  for (const name of names) materials.set(name, createSceneMaterial(name));

  const manager = new THREE.LoadingManager();
  manager.onProgress = (url, loaded, total) => {
    onProgress?.(`Geometria ${loaded}/${total} · ${url.split('/').pop()}`, total ? loaded / total : 0);
  };

  const templates = new Map();
  await Promise.all(assetIds.map(async (id) => {
    const loader = new OBJLoader(manager);
    loader.setPath(SCENE_BASE);
    loader.setMaterials(mtl);
    let group;
    try {
      group = await loader.loadAsync(`${id}.obj`);
    } catch (error) {
      throw new Error(`Falha ao carregar o OBJ ${id}.obj. ${error?.message || error}`);
    }
    group.name = id;
    group.traverse((node) => {
      if (!node.isMesh) return;
      const assign = (material) => {
        const shared = materials.get(material?.name);
        if (!shared) throw new Error(`Peça ${id} usa o material desconhecido ${material?.name}.`);
        return shared;
      };
      node.material = Array.isArray(node.material) ? node.material.map(assign) : assign(node.material);
      node.castShadow = true;
      node.receiveShadow = true;
      if (node.geometry && !node.geometry.getAttribute('normal')) node.geometry.computeVertexNormals();
    });
    compactMaterialGroups(group);
    templates.set(id, group);
  }));

  if (templates.size !== 22) throw new Error(`Foram carregados ${templates.size} assets; o esperado é 22.`);
  return { layout, catalog, templates, materials };
}
