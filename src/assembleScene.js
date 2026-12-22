import * as THREE from 'three';
import { createSkyMaterial } from './materials.js';

function plane(name, vertices, material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.receiveShadow = true;
  return mesh;
}

export function assembleScenario(layout, templates, materials, { hazardsOnly = false } = {}) {
  const world = new THREE.Group();
  world.name = 'Cenario Blender Z-up';
  world.rotation.x = -Math.PI / 2;

  const layers = new Map();
  for (const [key, info] of Object.entries(layout.layers)) {
    const group = new THREE.Group();
    group.name = info.name;
    group.userData.purpose = info.purpose;
    world.add(group);
    layers.set(key, group);
  }

  const electrical = [];
  const colliders = new THREE.Group();
  colliders.name = 'COLISOES';
  colliders.visible = false;
  world.add(colliders);

  const colliderMaterial = {
    solid: new THREE.MeshBasicMaterial({ color: 0xffb15a, wireframe: true, depthTest: false }),
    timed_hazard: new THREE.MeshBasicMaterial({ color: 0xff5d4a, wireframe: true, depthTest: false }),
    other: new THREE.MeshBasicMaterial({ color: 0x7ec8ff, wireframe: true, depthTest: false })
  };

  for (const item of layout.instances) {
    if (hazardsOnly && !item.collider) continue;
    const source = templates.get(item.asset);
    if (!source) throw new Error(`Instância ${item.id} aponta para o asset ausente ${item.asset}.`);
    const wrapper = new THREE.Group();
    wrapper.name = item.id;
    wrapper.add(source.clone(true));
    const [x, y, z] = item.position;
    wrapper.position.set(x, y, z);
    const rotation = item.rotation_deg || [0, 0, 0];
    wrapper.rotation.set(
      THREE.MathUtils.degToRad(rotation[0]),
      THREE.MathUtils.degToRad(rotation[1]),
      THREE.MathUtils.degToRad(rotation[2]),
      'XYZ'
    );
    const scale = item.scale || [1, 1, 1];
    wrapper.scale.set(scale[0], scale[1], scale[2]);
    wrapper.userData = {
      asset: item.asset,
      layer: item.layer,
      role: item.role || 'decorativo',
      module: item.module ?? null,
      electrical: Boolean(item.electrical),
      phase: item.phase || 0,
      baseScale: scale.slice()
    };
    const layer = layers.get(item.layer);
    if (!layer) throw new Error(`Instância ${item.id} usa a camada desconhecida ${item.layer}.`);
    layer.add(wrapper);
    if (item.electrical) {
      electrical.push({ object: wrapper, baseZ: scale[2], phase: item.phase || 0 });
    }
    if (item.collider) {
      const size = item.collider.size;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(size[0], size[1], size[2]),
        colliderMaterial[item.collider.type] || colliderMaterial.other
      );
      box.name = `COL • ${item.id}`;
      const center = item.collider.center;
      box.position.set(center[0], center[1], center[2]);
      box.userData = { type: item.collider.type || 'obstacle', source: item.id, guide: true };
      colliders.add(box);
    }
  }

  if (hazardsOnly) return { world, electrical, colliders, instanceCount: layout.instances.filter(item => item.collider).length };

  const sandMaterial = materials.get('NDV_MAT_01');
  if (!sandMaterial) throw new Error('Não encontrei NDV_MAT_01 (areia) para o solo de continuidade.');
  world.add(plane(
    'Solo de continuidade',
    [-250, -90, -2.4, 500, -90, -2.4, 500, 180, -2.4, -250, 180, -2.4],
    sandMaterial
  ));

  const sky = plane(
    'Ceu tridimensional',
    [-700, 210, -30, 900, 210, -30, 900, 210, 350, -700, 210, 350],
    createSkyMaterial()
  );
  sky.castShadow = false;
  sky.receiveShadow = false;
  world.add(sky);

  return { world, electrical, colliders, instanceCount: layout.instances.length };
}
