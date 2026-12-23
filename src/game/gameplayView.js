import * as THREE from 'three';
import { SHIP_ARM_X } from '../coordinates.js';
import { glowTexture } from '../fx/glow.js';
import { ASTEROID_HIT_SCALE, EMITTER_RADIUS, HEART_RADIUS, PROJECTILE_RADIUS } from './course.js';
import { SONAR_ECHO_GAP, SONAR_ECHOES, arcActive, shipX, shipY } from './simulation.js';

/** Laranja de perigo: asteroides, projéteis e emissores. O âmbar dourado fica para o cenário. */
const HAZARD = new THREE.Color(1, 0.33, 0.1);
const HEART = new THREE.Color(1, 0.3, 0.5);
const SONAR_GOLD = new THREE.Color('#ffb84a');
/** Miolo da explosão do sonar: o laranja de perigo, somado ao roxo do cenário, ficaria magenta. */
const BLAST_CORE = new THREE.Color('#ffe2a8');
const STREAK = new THREE.Color('#cfeeff');
const VARIANTS = 4;
const DEBRIS_PER_ROCK = 9;
const DEBUG_VERTICES = 8000;
/** Linhas de velocidade: faixa em metros atrás e à frente do braço da nave, cobrindo a largura da tela. */
const STREAKS = 26;
const STREAK_BACK = 20;
const STREAK_AHEAD = 52;

function hashUnit(text, seed) {
  let h = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
}

function heartGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(5, 5);
  shape.bezierCurveTo(5, 5, 4, 0, 0, 0);
  shape.bezierCurveTo(-6, 0, -6, 7, -6, 7);
  shape.bezierCurveTo(-6, 11, -3, 15.4, 5, 19);
  shape.bezierCurveTo(12, 15.4, 16, 11, 16, 7);
  shape.bezierCurveTo(16, 7, 16, 0, 10, 0);
  shape.bezierCurveTo(7, 0, 5, 5, 5, 5);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 4,
    bevelEnabled: true,
    bevelThickness: 1.6,
    bevelSize: 1.4,
    bevelSegments: 1,
    curveSegments: 4
  });
  geometry.center();
  geometry.rotateZ(Math.PI);
  geometry.scale(0.1, 0.1, 0.1);
  geometry.computeVertexNormals();
  return geometry;
}

/** Icosaedro deformado: vértices coincidentes recebem o mesmo deslocamento e as faces continuam fechadas. */
function rockGeometry(variant) {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.getAttribute('position');
  const vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    const key = `${vertex.x.toFixed(3)},${vertex.y.toFixed(3)},${vertex.z.toFixed(3)}`;
    vertex.multiplyScalar(0.78 + 0.4 * hashUnit(key, variant * 977 + 13));
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  geometry.scale(1, 0.84 + 0.05 * variant, 0.9);
  geometry.computeVertexNormals();
  return geometry;
}

/** Traço de vento: cabeça curta à esquerda, no sentido em que corre, e cauda longa à direita. */
function streakTexture() {
  const size = 32;
  const data = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const u = i / (size - 1);
    const alpha = u < 0.12 ? u / 0.12 : (1 - (u - 0.12) / 0.88) ** 1.5;
    data.set([255, 255, 255, Math.round(255 * alpha)], i * 4);
  }
  const texture = new THREE.DataTexture(data, size, 1);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function additive(color, opacity, side = THREE.FrontSide) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    side,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
}

export function createGameplayView({ scene, course, config }) {
  const root = new THREE.Group();
  root.name = 'Gameplay (separado do cenário)';
  scene.add(root);

  const glow = glowTexture();
  const sprite = (color, opacity) =>
    new THREE.SpriteMaterial({
      map: glow,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });

  const materials = {
    heart: new THREE.MeshStandardMaterial({
      color: HEART,
      emissive: HEART,
      emissiveIntensity: 1.25,
      roughness: 0.38,
      metalness: 0.1,
      flatShading: true
    }),
    heartGlow: sprite(HEART, 0.42),
    rock: new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.2, 0.15, 0.24),
      emissive: new THREE.Color(0.22, 0.05, 0.02),
      roughness: 0.92,
      metalness: 0.05,
      flatShading: true
    }),
    rockHalo: additive(HAZARD, 0.42, THREE.BackSide),
    boltCore: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.55), toneMapped: false }),
    boltTrail: additive(HAZARD, 0.5),
    boltGlow: sprite(HAZARD, 0.9),
    emitterBody: new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.11, 0.1, 0.16),
      roughness: 0.55,
      metalness: 0.6,
      flatShading: true
    }),
    emitterTrim: new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.55, 0.22, 0.1),
      roughness: 0.4,
      metalness: 0.8,
      flatShading: true
    }),
    portalRing: new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.75, 0.45, 0.2),
      emissive: new THREE.Color(1, 0.62, 0.22),
      emissiveIntensity: 1.4,
      roughness: 0.35,
      metalness: 0.85,
      flatShading: true
    }),
    portalShard: new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.3, 0.9, 1),
      emissive: new THREE.Color(0.2, 0.85, 1),
      emissiveIntensity: 1.6,
      flatShading: true
    }),
    beacon: new THREE.MeshStandardMaterial({ color: 0x1b1a26, roughness: 0.6, metalness: 0.5, flatShading: true }),
    burst: additive(HEART, 0.9),
    impact: additive(HAZARD, 0.9),
    ember: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.2), toneMapped: false })
  };

  const geometries = {
    heart: heartGeometry(),
    rocks: Array.from({ length: VARIANTS }, (_, variant) => rockGeometry(variant)),
    bolt: new THREE.OctahedronGeometry(1, 0).scale(1.9, 0.75, 0.75),
    trail: new THREE.ConeGeometry(0.42, 2.6, 5, 1, true).rotateZ(Math.PI / 2).translate(-1.6, 0, 0),
    ring: new THREE.RingGeometry(0.82, 1, 24),
    shard: new THREE.TetrahedronGeometry(1, 0),
    // Plano do sonar em unidades do alcance: cobre o cone para frente até ±48°.
    sonar: new THREE.PlaneGeometry(1, 1.5).translate(0.5, 0, 0)
  };

  // Sonar: arcos dourados de traço fino com largura constante em pixels; a frente vem seguida dos ecos.
  const sonarMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    defines: { ECHOES: SONAR_ECHOES },
    uniforms: {
      uColor: { value: SONAR_GOLD.clone() },
      uFront: { value: 0 },
      uGap: { value: SONAR_ECHO_GAP },
      uRange: { value: 1 },
      uCone: { value: 0.5 },
      uScale: { value: 1 }
    },
    vertexShader: 'varying vec2 vPos; void main(){ vPos = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uFront;
      uniform float uGap;
      uniform float uRange;
      uniform float uCone;
      uniform float uScale;
      varying vec2 vPos;
      void main() {
        vec2 p = vPos * uScale;
        float r = length(p);
        float cone = 1.0 - smoothstep(uCone * 0.7, uCone, abs(atan(p.y, p.x)));
        float px = max(fwidth(r), 1e-4);
        float light = 0.0;
        for (int k = 0; k <= ECHOES; k++) {
          float rk = uFront - float(k) * uGap;
          float d = abs(r - rk);
          float stroke = 1.0 - smoothstep(0.35 * px, 1.35 * px, d);
          float halo = 0.22 * exp(-d / (3.0 * px));
          float life = smoothstep(0.5, 1.6, rk) * (1.0 - smoothstep(uRange * 0.7, uRange, rk));
          light += (stroke + halo) * life * pow(0.5, float(k));
        }
        gl_FragColor = vec4(uColor, clamp(light * cone, 0.0, 1.0));
        #include <colorspace_fragment>
      }
    `
  });

  // Corações: um por ID estável do percurso.
  const hearts = new Map();
  course.hearts.forEach((heart, index) => {
    const group = new THREE.Group();
    group.name = `Coração ${heart.id}`;
    const mesh = new THREE.Mesh(geometries.heart, materials.heart);
    const halo = new THREE.Sprite(materials.heartGlow);
    halo.scale.setScalar(HEART_RADIUS * 3.2);
    group.add(halo, mesh);
    group.position.set(heart.x, heart.y, 0);
    group.userData = { id: heart.id, index };
    root.add(group);
    hearts.set(heart.id, { group, mesh, def: heart });
  });

  // Emissores fixos no plano de voo.
  const emitters = course.emitters.map((definition) => {
    const group = new THREE.Group();
    group.name = `Emissor ${definition.id}`;
    group.position.set(definition.x, definition.y, 0);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.95, 0.55, 6), materials.emitterBody);
    base.position.y = -0.78;
    const head = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.DodecahedronGeometry(EMITTER_RADIUS * 0.78, 0), materials.emitterBody);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 1.3, 5).rotateZ(-Math.PI / 2), materials.emitterTrim);
    barrel.position.x = 0.95;
    const eyeMaterial = new THREE.MeshBasicMaterial({ color: HAZARD.clone(), toneMapped: false });
    const eye = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), eyeMaterial);
    eye.position.set(0.55, 0.18, 0.35);
    const eyeGlowMaterial = sprite(HAZARD, 0.8);
    const eyeGlow = new THREE.Sprite(eyeGlowMaterial);
    eyeGlow.scale.setScalar(2.2);
    eyeGlow.position.copy(eye.position);
    head.add(shell, barrel, eye, eyeGlow);
    const fins = [];
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.5), materials.emitterTrim);
      const angle = (i / 3) * Math.PI * 2;
      fin.position.set(Math.cos(angle) * 0.9, Math.sin(angle) * 0.9, -0.1);
      fin.rotation.z = angle;
      fins.push(fin);
    }
    group.add(base, head, ...fins);
    root.add(group);
    return { group, head, eyeMaterial, eyeGlowMaterial, def: definition };
  });

  // Portal de chegada com duas balizas.
  const portal = new THREE.Group();
  portal.name = 'Portal de chegada';
  portal.position.set(course.portal.x, course.portal.y, 0);
  const gate = new THREE.Group();
  gate.rotation.y = Math.PI / 2 - 0.62;
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(course.portal.radius, 0.34, 5, 20), materials.portalRing);
  const veilMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float swirl = 0.5 + 0.5 * sin(a * 5.0 + r * 9.0 - uTime * 2.6);
        float alpha = smoothstep(1.0, 0.15, r) * (0.18 + 0.32 * swirl);
        vec3 color = mix(vec3(0.2, 0.85, 1.0), vec3(1.0, 0.62, 0.25), swirl * r);
        gl_FragColor = vec4(color * alpha, alpha);
      }
    `
  });
  const veil = new THREE.Mesh(new THREE.CircleGeometry(course.portal.radius - 0.2, 24), veilMaterial);
  gate.add(ringMesh, veil);
  const shards = [];
  for (let i = 0; i < 8; i++) {
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0).scale(0.6, 1.5, 0.6), materials.portalShard);
    shards.push(shard);
    gate.add(shard);
  }
  portal.add(gate);
  const beacons = [-1, 1].map((side) => {
    const beacon = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 9, 6), materials.beacon);
    post.position.y = 4.5;
    const lampMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.9, 1), toneMapped: false });
    const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), lampMaterial);
    lamp.position.y = 9.3;
    const lampGlow = new THREE.Sprite(sprite(new THREE.Color(0.3, 0.9, 1), 0.85));
    lampGlow.scale.setScalar(3);
    lampGlow.position.y = 9.3;
    beacon.add(post, lamp, lampGlow);
    beacon.position.set(side * 1.2, -course.portal.y - 0.2, side * 4.2);
    portal.add(beacon);
    return { beacon, lampMaterial, glow: lampGlow };
  });
  root.add(portal);

  // Entidades dinâmicas: um objeto por ID, com reaproveitamento.
  const asteroidMeshes = new Map();
  const projectileMeshes = new Map();
  const sonarMeshes = new Map();
  const asteroidPool = Array.from({ length: VARIANTS }, () => []);
  const projectilePool = [];
  const sonarPool = [];
  const seen = new Set();

  function takeAsteroid(variant) {
    const pool = asteroidPool[variant % VARIANTS];
    if (pool.length) return pool.pop();
    const group = new THREE.Group();
    const body = new THREE.Mesh(geometries.rocks[variant % VARIANTS], materials.rock);
    const halo = new THREE.Mesh(geometries.rocks[variant % VARIANTS], materials.rockHalo);
    halo.scale.setScalar(1.13);
    group.add(body, halo);
    group.userData.variant = variant % VARIANTS;
    root.add(group);
    return group;
  }

  function takeProjectile() {
    if (projectilePool.length) return projectilePool.pop();
    const group = new THREE.Group();
    const core = new THREE.Mesh(geometries.bolt, materials.boltCore);
    core.scale.setScalar(PROJECTILE_RADIUS * 1.45);
    const trail = new THREE.Mesh(geometries.trail, materials.boltTrail);
    trail.scale.setScalar(PROJECTILE_RADIUS * 1.5);
    const halo = new THREE.Sprite(materials.boltGlow);
    halo.scale.setScalar(PROJECTILE_RADIUS * 7);
    group.add(trail, halo, core);
    root.add(group);
    return group;
  }

  function takeSonar() {
    if (sonarPool.length) return sonarPool.pop();
    const mesh = new THREE.Mesh(geometries.sonar, sonarMaterial.clone());
    mesh.renderOrder = 2;
    root.add(mesh);
    return mesh;
  }

  // Ocultos desde o início para renderer.compile: o primeiro sonar e a primeira explosão não travam o quadro.
  const warmSonar = takeSonar();
  warmSonar.visible = false;
  sonarPool.push(warmSonar);
  for (const material of [materials.ember, materials.impact]) {
    const warm = new THREE.Mesh(material === materials.ember ? geometries.shard : geometries.ring, material);
    warm.visible = false;
    root.add(warm);
  }

  // Efeitos de coleta e impacto, animados em tempo real.
  const bursts = [];
  const debris = [];
  function addBurst(x, y, material, color, size) {
    const ring = new THREE.Mesh(geometries.ring, material.clone());
    ring.material.color.copy(color);
    ring.position.set(x, y, 0.4);
    const flash = new THREE.Sprite(sprite(color, 1));
    flash.position.set(x, y, 0.5);
    root.add(ring, flash);
    bursts.push({ ring, flash, age: 0, life: 0.6, size });
  }

  // Linhas de velocidade enquanto a nave acelera: só visuais, correm em tempo real em volta da câmera.
  const streakMaterial = new THREE.MeshBasicMaterial({
    map: streakTexture(),
    color: STREAK,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const streakMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), streakMaterial, STREAKS);
  streakMesh.name = 'Linhas de velocidade';
  streakMesh.frustumCulled = false;
  streakMesh.visible = false;
  root.add(streakMesh);
  const streakMatrix = new THREE.Matrix4();
  const streakPosition = new THREE.Vector3();
  const streakScale = new THREE.Vector3();
  const streakRotation = new THREE.Quaternion();
  function respawnStreak(streak, rx) {
    streak.rx = rx;
    streak.y = 1.5 + Math.random() * 15.5;
    streak.z = -6 + Math.random() * 11;
    streak.length = 2.5 + Math.random() * 3.5;
    streak.width = 0.03 + Math.random() * 0.04;
    streak.speed = 114 + Math.random() * 90;
  }
  const streaks = Array.from({ length: STREAKS }, (_, i) => {
    const streak = {};
    respawnStreak(streak, -STREAK_BACK + ((i + Math.random()) / STREAKS) * (STREAK_BACK + STREAK_AHEAD));
    streakMesh.setColorAt(i, new THREE.Color().setScalar(0.6 + 0.4 * Math.random()));
    return streak;
  });

  function updateStreaks(realSeconds, speed, scroll, reduced) {
    const strength = reduced ? speed * 0.5 : speed;
    streakMesh.visible = strength > 0.01;
    if (!streakMesh.visible) return;
    streakMaterial.opacity = 0.75 * strength;
    const anchor = SHIP_ARM_X + scroll;
    streaks.forEach((streak, i) => {
      streak.rx -= realSeconds * streak.speed * (0.35 + 0.65 * speed);
      if (streak.rx < -STREAK_BACK) respawnStreak(streak, STREAK_AHEAD + Math.random() * 4);
      streakPosition.set(anchor + streak.rx, streak.y, streak.z);
      streakScale.set(streak.length * (0.5 + 0.5 * speed), streak.width, 1);
      streakMesh.setMatrixAt(i, streakMatrix.compose(streakPosition, streakRotation, streakScale));
    });
    streakMesh.instanceMatrix.needsUpdate = true;
  }

  // Volumes de colisão do gameplay no plano de voo.
  const debugPositions = new Float32Array(DEBUG_VERTICES * 3);
  const debugColors = new Float32Array(DEBUG_VERTICES * 3);
  const debugGeometry = new THREE.BufferGeometry();
  debugGeometry.setAttribute('position', new THREE.BufferAttribute(debugPositions, 3).setUsage(THREE.DynamicDrawUsage));
  debugGeometry.setAttribute('color', new THREE.BufferAttribute(debugColors, 3).setUsage(THREE.DynamicDrawUsage));
  const debugLines = new THREE.LineSegments(
    debugGeometry,
    new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, toneMapped: false })
  );
  debugLines.frustumCulled = false;
  debugLines.renderOrder = 10;
  debugLines.visible = false;
  root.add(debugLines);
  let debugCount = 0;

  function debugSegment(x0, y0, x1, y1, color) {
    if (debugCount + 2 > DEBUG_VERTICES) return;
    const i = debugCount * 3;
    debugPositions.set([x0, y0, 0.2, x1, y1, 0.2], i);
    debugColors.set([color.r, color.g, color.b, color.r, color.g, color.b], i);
    debugCount += 2;
  }

  function debugCircle(x, y, radius, color, segments = 18) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      debugSegment(x + Math.cos(a0) * radius, y + Math.sin(a0) * radius, x + Math.cos(a1) * radius, y + Math.sin(a1) * radius, color);
    }
  }

  function debugBox(box, color) {
    debugSegment(box.minX, box.minY, box.maxX, box.minY, color);
    debugSegment(box.maxX, box.minY, box.maxX, box.maxY, color);
    debugSegment(box.maxX, box.maxY, box.minX, box.maxY, color);
    debugSegment(box.minX, box.maxY, box.minX, box.minY, color);
  }

  const DEBUG_SHIP = new THREE.Color(0.4, 1, 0.75);
  const DEBUG_HAZARD = new THREE.Color(1, 0.45, 0.2);
  const DEBUG_ARC_ON = new THREE.Color(1, 0.85, 0.2);
  const DEBUG_ARC_OFF = new THREE.Color(0.45, 0.4, 0.3);
  const DEBUG_HEART = new THREE.Color(1, 0.4, 0.65);

  function paintDebug(state, shapes, collected) {
    debugCount = 0;
    if (shapes) {
      const nx = -(shapes.by - shapes.ay);
      const ny = shapes.bx - shapes.ax;
      const length = Math.hypot(nx, ny) || 1;
      const ox = (nx / length) * shapes.bodyR;
      const oy = (ny / length) * shapes.bodyR;
      debugSegment(shapes.ax + ox, shapes.ay + oy, shapes.bx + ox, shapes.by + oy, DEBUG_SHIP);
      debugSegment(shapes.ax - ox, shapes.ay - oy, shapes.bx - ox, shapes.by - oy, DEBUG_SHIP);
      debugCircle(shapes.ax, shapes.ay, shapes.bodyR, DEBUG_SHIP, 12);
      debugCircle(shapes.bx, shapes.by, shapes.bodyR, DEBUG_SHIP, 12);
      debugCircle(shapes.rx, shapes.ry, shapes.ringR, DEBUG_SHIP);
    }
    for (const asteroid of state.asteroids) debugCircle(asteroid.x, asteroid.y, asteroid.r * ASTEROID_HIT_SCALE, DEBUG_HAZARD);
    for (const projectile of state.projectiles) debugCircle(projectile.x, projectile.y, PROJECTILE_RADIUS, DEBUG_HAZARD, 8);
    for (const emitter of course.emitters) debugCircle(emitter.x, emitter.y, EMITTER_RADIUS, DEBUG_HAZARD);
    for (const heart of course.hearts) if (!collected.has(heart.id)) debugCircle(heart.x, heart.y, HEART_RADIUS, DEBUG_HEART);
    for (const hazard of course.hazards) {
      if (hazard.kind === 'arc') debugBox(hazard, arcActive(state.time, hazard.phase, config.tempestade) ? DEBUG_ARC_ON : DEBUG_ARC_OFF);
      else debugBox(hazard, DEBUG_HAZARD);
    }
    debugGeometry.setDrawRange(0, debugCount);
    debugGeometry.attributes.position.needsUpdate = true;
    debugGeometry.attributes.color.needsUpdate = true;
  }

  /** Desenha o estado indicado (simulação atual ou estado interpolado do rewind). */
  function sync(state, { collected, showColliders = false, shapes = null } = {}) {
    const time = state.time;
    for (const [id, item] of hearts) {
      const visible = !collected.has(id);
      item.group.visible = visible;
      if (!visible) continue;
      const index = item.group.userData.index;
      item.group.position.y = item.def.y + 0.22 * Math.sin(time * 2.2 + index * 1.7);
      item.mesh.rotation.y = time * 1.6 + index;
      item.mesh.scale.setScalar(1 + 0.07 * Math.sin(time * 5.2 + index));
    }

    seen.clear();
    for (const asteroid of state.asteroids) {
      seen.add(asteroid.id);
      let group = asteroidMeshes.get(asteroid.id);
      if (!group) {
        group = takeAsteroid(asteroid.variant);
        asteroidMeshes.set(asteroid.id, group);
      }
      group.visible = true;
      group.position.set(asteroid.x, asteroid.y, 0);
      group.rotation.set(asteroid.rot * 0.6, asteroid.rot, asteroid.rot * 0.35);
      group.scale.setScalar(asteroid.r);
    }
    for (const [id, group] of asteroidMeshes) {
      if (seen.has(id)) continue;
      group.visible = false;
      asteroidPool[group.userData.variant].push(group);
      asteroidMeshes.delete(id);
    }

    seen.clear();
    for (const projectile of state.projectiles) {
      seen.add(projectile.id);
      let group = projectileMeshes.get(projectile.id);
      if (!group) {
        group = takeProjectile();
        projectileMeshes.set(projectile.id, group);
      }
      group.visible = true;
      group.position.set(projectile.x, projectile.y, 0);
      group.rotation.z = Math.atan2(projectile.vy, projectile.vx);
    }
    for (const [id, group] of projectileMeshes) {
      if (seen.has(id)) continue;
      group.visible = false;
      projectilePool.push(group);
      projectileMeshes.delete(id);
    }

    seen.clear();
    for (const pulse of state.sonars) {
      seen.add(pulse.id);
      let mesh = sonarMeshes.get(pulse.id);
      if (!mesh) {
        mesh = takeSonar();
        sonarMeshes.set(pulse.id, mesh);
      }
      const reach = pulse.range + SONAR_ECHOES * SONAR_ECHO_GAP;
      mesh.visible = true;
      mesh.position.set(pulse.x, pulse.y, 0.3);
      mesh.rotation.z = pulse.dir;
      mesh.scale.setScalar(reach);
      const uniforms = mesh.material.uniforms;
      uniforms.uFront.value = pulse.age * pulse.speed;
      uniforms.uRange.value = pulse.range;
      uniforms.uCone.value = pulse.cone;
      uniforms.uScale.value = reach;
    }
    for (const [id, mesh] of sonarMeshes) {
      if (seen.has(id)) continue;
      mesh.visible = false;
      sonarPool.push(mesh);
      sonarMeshes.delete(id);
    }

    const px = shipX(state);
    const py = shipY(state);
    emitters.forEach((emitter, index) => {
      const status = state.emitters[index];
      emitter.head.rotation.z = Math.atan2(py - emitter.def.y, px - emitter.def.x);
      const charge = status.armed ? 1 - Math.min(1, status.cooldown / 0.45) : 0;
      const heat = 0.35 + 0.65 * Math.max(charge, 0);
      emitter.eyeMaterial.color.copy(HAZARD).multiplyScalar(0.5 + heat * 1.3);
      emitter.eyeGlowMaterial.opacity = 0.25 + heat * 0.75;
    });

    veilMaterial.uniforms.uTime.value = time;
    gate.rotation.z = time * 0.15;
    shards.forEach((shard, i) => {
      const angle = (i / shards.length) * Math.PI * 2 + time * 0.5;
      const radius = course.portal.radius + 1.1;
      shard.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
      shard.rotation.set(time + i, time * 0.7, angle);
    });
    beacons.forEach((item, i) => {
      const blink = 0.5 + 0.5 * Math.sin(time * 4 + i * Math.PI);
      item.lampMaterial.color.setRGB(0.3 + 0.7 * blink, 0.9, 1);
      item.glow.material.opacity = 0.35 + 0.6 * blink;
    });

    debugLines.visible = showColliders;
    if (showColliders) paintDebug(state, shapes, collected);
  }

  /** Efeitos em tempo real. `speed` é a aceleração desenhada (0–1) e `scroll`, o avanço da câmera. */
  function update(realSeconds, { speed = 0, scroll = 0, reduced = false } = {}) {
    updateStreaks(realSeconds, speed, scroll, reduced);
    for (let i = bursts.length - 1; i >= 0; i--) {
      const burst = bursts[i];
      burst.age += realSeconds;
      const t = Math.min(1, burst.age / burst.life);
      burst.ring.scale.setScalar(burst.size * (0.4 + 2.2 * t));
      burst.ring.material.opacity = 0.9 * (1 - t);
      burst.flash.scale.setScalar(burst.size * (2.4 + 2 * t));
      burst.flash.material.opacity = 1 - t;
      if (t >= 1) {
        root.remove(burst.ring, burst.flash);
        burst.ring.material.dispose();
        burst.flash.material.dispose();
        bursts.splice(i, 1);
      }
    }
    for (let i = debris.length - 1; i >= 0; i--) {
      const piece = debris[i];
      piece.age += realSeconds;
      const t = piece.age / piece.life;
      if (t >= 1) {
        root.remove(piece.mesh);
        debris.splice(i, 1);
        continue;
      }
      piece.vy -= 9 * realSeconds;
      piece.mesh.position.x += piece.vx * realSeconds;
      piece.mesh.position.y += piece.vy * realSeconds;
      piece.mesh.position.z += piece.vz * realSeconds;
      piece.mesh.rotation.x += piece.spin * realSeconds;
      piece.mesh.rotation.y += piece.spin * 0.7 * realSeconds;
      piece.mesh.scale.setScalar(piece.size * (1 - t * t));
    }
  }

  function heartBurst(id) {
    const item = hearts.get(id);
    if (item) addBurst(item.def.x, item.group.position.y, materials.burst, HEART, 1.6);
  }

  function impactBurst(x, y) {
    addBurst(x, y, materials.impact, HAZARD, 2.2);
  }

  /** Pedra atingida pelo sonar: anel dourado, clarão branco-dourado e estilhaços (metade em brasa). */
  function rockBurst({ x, y, r, vx = 0, vy = 0 }) {
    addBurst(x, y, materials.impact, SONAR_GOLD, r * 1.5);
    addBurst(x, y, materials.impact, BLAST_CORE, r * 0.9);
    for (let i = 0; i < DEBRIS_PER_ROCK; i++) {
      const mesh = new THREE.Mesh(geometries.shard, i % 2 === 0 ? materials.ember : materials.rock);
      const angle = (i / DEBRIS_PER_ROCK) * Math.PI * 2 + Math.random() * 0.6;
      const speed = 3 + Math.random() * 5;
      const size = r * (0.22 + Math.random() * 0.22);
      mesh.position.set(x, y, (Math.random() - 0.5) * r);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      mesh.scale.setScalar(size);
      root.add(mesh);
      debris.push({
        mesh,
        vx: vx * 0.4 + Math.cos(angle) * speed,
        vy: vy * 0.4 + Math.sin(angle) * speed,
        vz: (Math.random() - 0.5) * 4,
        spin: (Math.random() - 0.5) * 12,
        size,
        age: 0,
        life: 0.7 + Math.random() * 0.35
      });
    }
  }

  function counts() {
    let heartsVisible = 0;
    for (const item of hearts.values()) if (item.group.visible) heartsVisible += 1;
    return {
      hearts: heartsVisible,
      asteroids: asteroidMeshes.size,
      projectiles: projectileMeshes.size,
      sonars: sonarMeshes.size,
      debris: debris.length,
      streaks: streakMesh.visible ? Number(streakMaterial.opacity.toFixed(3)) : 0,
      asteroidIds: [...asteroidMeshes.keys()],
      projectileIds: [...projectileMeshes.keys()]
    };
  }

  return { root, sync, update, heartBurst, impactBurst, rockBurst, counts };
}
