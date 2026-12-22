import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const LEVELS = [
  { id: 'dunes', name: 'Mar de Dunas', number: 1, line: 'Entre ruínas gigantes, o deserto guarda o tempo.', sky: '#183d43', horizon: '#e9a35a', fog: '#b88a58', sand: '#bc702b', rock: '#805637', far: '#a48465', dark: '#183b3e', sun: '#ffdb83', key: '#ffcc87', fill: '#65c9cf', ambient: .75, energy: '#5ff8e7' },
  { id: 'canyons', name: 'Cânions de Cobre', number: 2, line: 'Fendas de luz cortam um labirinto de pedra.', sky: '#232841', horizon: '#c5a2a5', fog: '#8b829d', sand: '#98583b', rock: '#b9683e', far: '#746981', dark: '#163943', sun: '#ffe4ad', key: '#ffbc78', fill: '#58c9ee', ambient: .65, energy: '#3df5ed' },
  { id: 'temples', name: 'Templos do Tempo', number: 3, line: 'A última ampulheta espera além das ruínas.', sky: '#101c43', horizon: '#866595', fog: '#484266', sand: '#69506c', rock: '#69546e', far: '#5b547e', dark: '#152b46', sun: '#8beaff', key: '#8ac8ff', fill: '#b49af4', ambient: .65, energy: '#ffc16a' }
];

export function resolveLevel(id) { return LEVELS.find((level) => level.id === id) || LEVELS[0]; }
const hash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** All decoration lives behind the flight plane. Static meshes are merged by
 * material into 48 m chunks: frustum culling remains useful without hundreds
 * of draw calls. Only the selected world is constructed. No large textures. */
export function createWorld(scene, level, quality) {
  const root = new THREE.Group();
  root.name = level.name;
  scene.add(root);
  scene.fog = new THREE.Fog(level.fog, 120, 420);
  scene.background = new THREE.Color(level.sky);
  const material = (name, color, extra = {}) => new THREE.MeshStandardMaterial({ name, color, roughness: .86, flatShading: true, ...extra });
  const mats = {
    sand: material('sand', level.sand),
    rock: material('rock', level.rock),
    far: material('far', level.far),
    dark: material('dark', level.dark),
    copper: material('copper', '#946344', { metalness: .48, roughness: .48 }),
    glow: material('glow', level.energy, { emissive: level.energy, emissiveIntensity: 3.5 }),
    cyan: material('cyan', '#45cfdc', { emissive: '#22dbef', emissiveIntensity: 2.8 }),
    amber: material('amber', '#f4bd72', { emissive: '#ffad45', emissiveIntensity: 3.5 })
  };
  const geometries = {
    box: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
    rock: new THREE.IcosahedronGeometry(1, 0),
    pillar: new THREE.CylinderGeometry(.73, 1, 1, 6, 1).toNonIndexed(),
    crystal: new THREE.ConeGeometry(1, 1, 5).toNonIndexed()
  };
  const bins = new Map();
  const transform = new THREE.Object3D();
  function add(g, m, x, y, z, sx = 1, sy = 1, sz = 1, rz = 0, ry = 0) {
    const geo = typeof g === 'string' ? geometries[g] : g;
    transform.position.set(x, y, z); transform.scale.set(sx, sy, sz); transform.rotation.set(0, ry, rz); transform.updateMatrix();
    const copy = geo.clone().applyMatrix4(transform.matrix);
    // Unify attribute schemas across the primitive families before merging.
    copy.deleteAttribute('uv');
    const key = `${m}:${Math.floor(x / 48)}`;
    if (!bins.has(key)) bins.set(key, { material: mats[m], pieces: [] });
    bins.get(key).pieces.push(copy);
  }
  function beam(x1, y1, x2, y2, z, width, mat = 'copper', depth = width) {
    const dx = x2 - x1, dy = y2 - y1;
    add('box', mat, (x1 + x2) / 2, (y1 + y2) / 2, z, width, Math.hypot(dx, dy), depth, -Math.atan2(dx, dy));
  }
  function dunes(zNear, zFar, baseY, amplitude, mat, seed) {
    for (let chunk = -2; chunk < 10; chunk++) {
      const data = [];
      const point = (i, j) => {
        const x = chunk * 48 + i * 8;
        const z = zNear + j * (zFar - zNear) / 6;
        // The same height function at every depth boundary prevents cracks.
        const depth = THREE.MathUtils.clamp((-z - 10) / 95, 0, 1);
        const ridge = Math.sin(x * .048 + z * .032 + 2) + .44 * Math.sin(x * .113 - z * .046 + 6);
        const h = -4 + depth * (5 + 7 * ridge) + Math.sin(x * .075 + z * .07) * .8;
        return [x, h, z];
      };
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
        const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1);
        data.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(data, 3)); geo.computeVertexNormals();
      add(geo, mat, 0, 0, 0); geo.dispose();
    }
  }
  // The near ground is low enough that it cannot obscure the playable corridor.
  dunes(18, -15, -4, 1.4, 'sand', 5);
  dunes(-15, -62, -2, level.id === 'dunes' ? 5 : 2.5, 'sand', 2);
  dunes(-62, -240, 1, 9, 'far', 7);
  for (let i = 0; i < 21; i++) {
    const x = -100 + i * 24;
    const h = 18 + hash(i + 90) * 27;
    add('pillar', 'far', x, h / 2 - 6, -175, 18 + hash(i) * 12, h, 15, 0, hash(i) * .7);
    add('pillar', 'far', x + 2, h - 4, -176, 9, h * .35, 10);
  }
  // Near silhouettes frame the bottom edge, never the flight lane.
  for (let i = 0; i < 35; i++) {
    const x = -65 + i * 12;
    add('rock', 'dark', x, -5.4, 22, 5 + hash(i) * 5, 2.5 + hash(i + 4) * 2, 3, hash(i) * .8);
    if (i % 3 === 0) add('crystal', 'cyan', x + 2, -2.4, 16, .35, 1.3, .35, .3);
  }
  const arc = (x, y, z, radius, start, length, mat, thickness = 2) => {
    const geo = new THREE.TorusGeometry(radius, thickness, 4, Math.ceil(length * 9), length).toNonIndexed();
    add(geo, mat, x, y, z, 1, 1, 1, start); geo.dispose();
  };
  const gate = (x, y, z, radius) => {
    arc(x, y, z, radius, .05, Math.PI * .44, 'copper', 2.1);
    arc(x, y, z, radius, Math.PI * .53, Math.PI * .55, 'rock', 2.4);
    arc(x, y, z, radius, Math.PI * 1.14, Math.PI * .79, 'copper', 2.1);
    arc(x, y, z + 2.1, radius, .15, Math.PI * .3, 'cyan', .11);
    arc(x, y, z + 2.1, radius, Math.PI * .58, Math.PI * .38, 'cyan', .11);
    for (let j = 0; j < 12; j++) {
      const a = j / 12 * Math.PI * 2;
      add('box', 'rock', x + Math.cos(a) * radius, y + Math.sin(a) * radius, z, 2.5, 4.5, 6, a - Math.PI / 2);
    }
  };
  const moving = [];
  if (level.id === 'dunes') {
    for (const [x, z, r] of [[24, -65, 25], [164, -80, 31], [296, -61, 23]]) {
      gate(x, 5, z, r);
      add('box', 'rock', x - r, -1, z, 11, 8, 10, -.14);
      add('rock', 'rock', x + r - 4, 1, z + 7, 9, 6, 9, .4);
    }
    for (let i = 0; i < 18; i++) {
      const x = i * 24 - 48, z = -19 - hash(i) * 12;
      add('pillar', 'rock', x, 2, z, 1.8, 7, 2);
      add('box', 'cyan', x, 3.6, z + 1.7, .22, 3.4, .18);
      add('crystal', 'cyan', x, 5.6, z + 1.8, .46, 1, .4, Math.PI);
    }
  } else if (level.id === 'canyons') {
    for (let i = 0; i < 14; i++) {
      const x = -65 + i * 31, h = 27 + hash(i + 52) * 23, z = -37 - (i % 3) * 12;
      add('pillar', 'rock', x, h / 2 - 7, z, 9 + hash(i) * 5, h, 10, 0, .17);
      add('rock', 'rock', x - 3, 2, z + 6, 13, 9, 9, .3);
      add('pillar', 'sand', x + 1, h - 9, z - 2, 7.5, 7, 9);
      for (let j = 0; j < 4; j++) {
        const y1 = -2 + j * (h - 7) / 4, y2 = -2 + (j + 1) * (h - 7) / 4;
        beam(x + (j % 2) * 2, y1, x + ((j + 1) % 2) * 2, y2, z + 9.7, .2, 'cyan', .12);
      }
      if (i % 2 === 0) {
        add('box', 'copper', x + 11, 24, z + 2, 24, 1.3, 5);
        add('box', 'rock', x + 7, 23, z + 2, 16, 2, 6);
        beam(x + 1, 11, x + 15, 23, z + 3, .8);
        add('box', 'copper', x + 12, 27, z + 4, 22, .35, .35);
        for (let j = 0; j < 4; j++) add('box', 'copper', x + 3 + j * 5, 25.5, z + 4, .35, 3, .35);
      }
    }
    for (let i = 0; i < 5; i++) add('rock', 'dark', i * 93 - 45, 34, 5, 14, 7, 8, -.3);
  } else {
    for (const x of [30, 180, 330]) {
      const z = -67;
      for (let j = 0; j < 7; j++) {
        add('box', 'rock', x, j * 1.3 - 4, z + j * .45, 65 - j * 6, 1.3, 35 - j * 3);
        add('box', 'copper', x, j * 1.3 - 3.3, z + 19 - j * 1.1, 12, .13, 2.4);
      }
      gate(x, 18, z - 7, 16);
      for (const side of [-1, 1]) {
        add('pillar', 'rock', x + side * 26, 9, z, 6, 22, 6);
        add('crystal', 'copper', x + side * 26, 23, z, 5, 9, 5);
        add('box', 'amber', x + side * 26, 11, z + 5, .5, 12, .3);
      }
      const hourglass = new THREE.Group(); hourglass.position.set(x, 18, z - 4); root.add(hourglass);
      const hmesh = (g, m, y, sx, sy, sz, rz = 0) => {
        const mesh = new THREE.Mesh(g, m); mesh.position.y = y; mesh.scale.set(sx, sy, sz); mesh.rotation.z = rz; hourglass.add(mesh); return mesh;
      };
      const glass = material('glass', '#8ddbed', { transparent: true, opacity: .15, depthWrite: false, metalness: .15, roughness: .2, side: THREE.DoubleSide });
      const cone = new THREE.ConeGeometry(1, 1, 10);
      hmesh(cone, glass, 4.1, 4.6, 8, 4.6, Math.PI);
      hmesh(cone, glass, -4.1, 4.6, 8, 4.6);
      hmesh(cone, mats.amber, 4.2, 3.5, 6.5, 3.5, Math.PI);
      hmesh(cone, mats.amber, -6.3, 3.8, 3.6, 3.8);
      hmesh(geometries.box, mats.amber, 0, .13, 7, .13);
      for (const y of [-8.6, 8.6]) hmesh(geometries.pillar, mats.copper, y, 5.6, 1.3, 5.6);
      for (const side of [-1, 1]) {
        const pole = hmesh(geometries.pillar, mats.copper, 0, .35, 17, .35); pole.position.x = side * 5.3;
      }
      moving.push({ object: hourglass, base: 18, kind: 'hourglass', phase: x });
    }
    for (let i = 0; i < 23; i++) {
      const x = -65 + i * 19, z = -20 - hash(i) * 22;
      add('box', 'rock', x, -1, z, 6, 3, 7);
      add('box', 'copper', x, 1, z, 2.3, .6, 2.3);
      add('crystal', 'amber', x, 2.8, z, .8, 3, .8);
      if (i % 3 === 0) {
        const floating = new THREE.Mesh(geometries.rock, mats.rock);
        floating.position.set(x, 30 + hash(i) * 6, z - 25); floating.scale.set(6, 2.6, 4); root.add(floating);
        moving.push({ object: floating, base: floating.position.y, kind: 'rock', phase: i });
      }
    }
  }
  for (const { material: mat, pieces } of bins.values()) {
    const merged = mergeGeometries(pieces, false);
    if (!merged) throw new Error(`Falha ao montar ${mat.name}`);
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = mat === mats.rock || mat === mats.copper;
    mesh.receiveShadow = !['glow', 'cyan', 'amber'].includes(mat.name);
    root.add(mesh); pieces.forEach((piece) => piece.dispose());
  }
  const skyMaterial = new THREE.ShaderMaterial({
    depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(level.sky) }, bottom: { value: new THREE.Color(level.horizon) } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 vUv; uniform vec3 top; uniform vec3 bottom; void main(){vec3 c=mix(bottom,top,smoothstep(.15,.85,vUv.y));gl_FragColor=vec4(c,1.); #include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
  });
  // Preprocessor directives must start on their own lines.
  skyMaterial.fragmentShader = skyMaterial.fragmentShader.replace(' #include', '\n#include');
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(1500, 650), skyMaterial);
  sky.position.set(130, 105, -420); sky.renderOrder = -10; root.add(sky);
  const discMat = new THREE.MeshBasicMaterial({ color: level.sun, fog: false });
  discMat.color.multiplyScalar(1.8);
  let sunGeo;
  if (level.id === 'temples') {
    const crescent = new THREE.Shape();
    crescent.absarc(0, 0, 18, Math.PI * .5, Math.PI * 1.5, false);
    crescent.quadraticCurveTo(-19, 0, 0, 18);
    sunGeo = new THREE.ShapeGeometry(crescent, 22);
  } else sunGeo = new THREE.CircleGeometry(19, 24);
  const sun = new THREE.Mesh(sunGeo, discMat); sun.position.set(57, 42, -240); root.add(sun);
  // A few transparent ribbons suggest shafts of light; no ray marching.
  const shafts = [];
  const shaftMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { tint: { value: new THREE.Color(level.sun) } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 vUv; uniform vec3 tint; void main(){float edge=pow(sin(vUv.x*3.14159),2.);float fade=sin(vUv.y*3.14159);gl_FragColor=vec4(tint,edge*fade*.075);}'
  });
  if (quality !== 'low') for (let i = 0; i < 4; i++) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3 + i, 72), shaftMaterial);
    mesh.position.set(i * 22 - 22, 23, -38 - i * 8); mesh.rotation.z = -.55; root.add(mesh); shafts.push(mesh);
  }
  const dustPositions = [];
  for (let i = 0; i < (quality === 'low' ? 50 : 140); i++) dustPositions.push(hash(i + 30) * 110 - 55, hash(i + 130) * 40 - 8, -15 - hash(i + 230) * 60);
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: level.sun, size: .11, transparent: true, opacity: .48, depthWrite: false })); root.add(dust);
  return {
    root,
    update(time, scroll, reduced = false) {
      sky.position.x = scroll;
      sun.position.x = 57 + scroll * .8;
      dust.position.x = scroll + (reduced ? 0 : Math.sin(time * .13) * 2);
      dust.position.y = reduced ? 0 : Math.sin(time * .23) * .5;
      shafts.forEach((mesh, i) => { mesh.position.x = scroll + i * 22 - 22; mesh.visible = !reduced; });
      for (const item of moving) {
        item.object.position.y = item.base + (reduced ? 0 : Math.sin(time * .5 + item.phase) * .45);
        if (item.kind === 'hourglass') item.object.rotation.z = reduced ? 0 : Math.sin(time * .13) * .06;
      }
    }
  };
}
