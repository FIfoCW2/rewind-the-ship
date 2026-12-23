/**
 * Camada de gameplay do percurso "Noite de Vidro", separada da composição do Blender.
 * Coordenadas já em Three.js: x avança, y sobe, o plano de voo é z = 0.
 */

export const FLIGHT_LIMITS = Object.freeze({
  minY: 3,
  maxY: 15,
  minOffsetX: -8,
  maxOffsetX: 20
});

export const HEART_RADIUS = 1.15;
export const EMITTER_RADIUS = 1.15;
export const PROJECTILE_RADIUS = 0.32;
/** Fração do raio visual do asteroide que conta como colisão. */
export const ASTEROID_HIT_SCALE = 0.85;

export const SPAWN_AHEAD = 38;
export const SPACING = 1.725;
const startX = -16;
const stretch = x => startX + (x - startX) * SPACING;
export const FINISH_X = stretch(236);

// Translate each gate as a unit so the electric beam still meets both pylons.
export function spaceLayout(layout) {
  return { ...layout, instances: layout.instances.map(item => {
    if (!item.collider) return item;
    const beam = layout.instances.find(other => other.collider?.type === 'timed_hazard' &&
      Math.abs(other.collider.center[0] - item.position[0]) <= other.collider.size[0] / 2);
    const anchor = beam?.collider.center[0] ?? item.collider.center[0];
    const shift = ([x,y,z]) => [x + stretch(anchor) - anchor,y,z];
    return { ...item, position: shift(item.position), collider: { ...item.collider, center: shift(item.collider.center) } };
  }) };
}

const HEARTS = [
  { id: 'H1', x: 4, y: 8.3 },
  { id: 'H2', x: 108, y: 11.4 },
  { id: 'H3', x: 170, y: 6.6 },
  { id: 'H4', x: 204, y: 12.2 }
];

const EMITTERS = [
  { id: 'E1', x: 88, y: 13.4, interval: 1.7, speed: 12, firstDelay: 0.5 },
  { id: 'E2', x: 150, y: 4.6, interval: 1.45, speed: 13, firstDelay: 0.4 },
  { id: 'E3', x: 214, y: 13.8, interval: 1.25, speed: 14, firstDelay: 0.3 }
];

/** Disparados quando o avanço da câmera passa de `at` metros. */
const EVENTS = [
  { at: 10, kind: 'tip', tip: 'pylons' },
  { at: 24, kind: 'asteroid', aim: true, radius: 1.6, speed: 3, tip: 'first-asteroid' },
  { at: 64, kind: 'wave', count: 2 },
  { at: 88, kind: 'asteroid', aim: true, radius: 1.3, speed: 4 },
  { at: 112, kind: 'wave', count: 3 },
  { at: 132, kind: 'wave', count: 4 },
  { at: 156, kind: 'asteroid', aim: true, radius: 1.4, speed: 4.5 },
  { at: 170, kind: 'wave', count: 3 },
  { at: 192, kind: 'wave', count: 4 },
  { at: 208, kind: 'asteroid', aim: true, radius: 1.5, speed: 5 },
  { at: 212, kind: 'wave', count: 2 }
];

/** Postes sólidos e arcos temporizados dos metadados de colisão do layout. */
export function buildStaticHazards(layout) {
  const hazards = [];
  for (const item of layout.instances) {
    if (!item.collider) continue;
    const [cx, cy, cz] = item.collider.center;
    const [sx, , sz] = item.collider.size;
    hazards.push({
      id: item.id,
      kind: item.collider.type === 'timed_hazard' ? 'arc' : 'pylon',
      minX: cx - sx / 2,
      maxX: cx + sx / 2,
      minY: cz - sz / 2,
      maxY: cz + sz / 2,
      // Profundidade original (Blender Y). No Three.js fica em z = −Y, atrás do plano de voo.
      depthZ: -cy,
      phase: item.phase || 0
    });
  }
  return hazards;
}

export function createCourse(layout, levelIndex = 0) {
  return {
    seed: ((layout.seed ?? 47) + levelIndex * 7919) >>> 0,
    hearts: HEARTS.map((heart, i) => ({ ...heart, x: stretch(heart.x), y: i === 0 ? heart.y : (levelIndex === 1 ? 18 - heart.y : levelIndex === 2 ? Math.min(13.5, heart.y + 1) : heart.y) })),
    emitters: EMITTERS.map((emitter) => ({ ...emitter, x: stretch(emitter.x), speed: emitter.speed * 3, interval: emitter.interval * (1 - .13 * levelIndex), y: levelIndex === 1 ? 18 - emitter.y : emitter.y, firstDelay: emitter.firstDelay - levelIndex * .06 })),
    events: EVENTS.map(event => {
      const scaled = { ...event, at: event.at * SPACING };
      if (event.kind === 'wave') {
        const tier = event.at < 120 ? 0 : event.at < 180 ? 1 : 2;
        scaled.count = 1 + tier + levelIndex;
      }
      return scaled;
    }),
    hazards: buildStaticHazards(spaceLayout(layout)),
    finishX: FINISH_X,
    portal: { x: FINISH_X + 4, y: 9.5, radius: 4.6 }
  };
}

export function courseLength(course, startX) {
  return course.finishX - startX;
}
