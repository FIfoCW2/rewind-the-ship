import { mergeGroups } from 'three/addons/utils/BufferGeometryUtils.js';

/** OBJ exporters often emit a new draw group every time a material changes.
 * Collapse identical material references per rigid mesh; preserve all rig parts. */
export function compactMaterialGroups(root) {
  root.traverse(mesh => {
    if (!mesh.isMesh || !Array.isArray(mesh.material) || !mesh.geometry.groups.length) return;
    const unique = [], remap = [];
    for (const material of mesh.material) {
      let index = unique.indexOf(material);
      if (index === -1) { index = unique.length; unique.push(material); }
      remap.push(index);
    }
    for (const group of mesh.geometry.groups) group.materialIndex = remap[group.materialIndex];
    mesh.material = unique;
    mergeGroups(mesh.geometry);
  });
}
