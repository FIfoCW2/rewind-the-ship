import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createWorld, LEVELS } from '../src/worlds.js';
import { createCourse } from '../src/game/course.js';
import { createGameConfig } from '../src/config.js';
import { createSession } from '../src/game/session.js';
import { createAutopilot } from '../src/game/autopilot.js';
const layout = JSON.parse(fs.readFileSync(new URL('../public/data/layout.json', import.meta.url)));
for (const level of LEVELS) {
  const scene = new THREE.Scene();
  const world = createWorld(scene, level, 'balanced');
  let triangles = 0, meshes = 0;
  world.root.traverse(object => {
    if (!object.isMesh) return;
    meshes++;
    const g = object.geometry;
    triangles += (g.index?.count ?? g.attributes.position.count) / 3;
    assert.ok([...g.attributes.position.array].every(Number.isFinite), 'finite geometry');
    g.computeBoundingSphere();
    assert.ok(Number.isFinite(g.boundingSphere.radius));
  });
  assert.ok(triangles < 50000, 'world geometry budget');
  assert.ok(meshes < 180, 'static draw budget');
  world.update(10, 100); world.update(7, 82); // Rewinding decorations uses absolute simulation time.
  const course = createCourse(layout, level.number - 1);
  const config = createGameConfig();
  const session = createSession({ course, config });
  const pilot = createAutopilot(course, config);
  session.start();
  for (let frame = 0; frame < 60 * 65 && session.phase !== 'victory' && session.phase !== 'gameover'; frame++) {
    session.frame(1 / 60, sim => pilot(sim, session.ledger.collected));
    session.drainEvents();
    if (session.phase === 'impact') session.requestRewind('test');
  }
  assert.equal(session.phase, 'victory', `${level.name} must have a traversable course`);
  console.log(`PASS ${level.name}: ${meshes} meshes, ${triangles} triangles, portal in ${session.sim.time.toFixed(1)} s`);
}

const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
const { applyLibelulaMaterials } = await import('../src/libelula-controller.js');
const { compactMaterialGroups } = await import('../src/optimize.js');
const ship = new OBJLoader().parse(fs.readFileSync(new URL('../public/assets/libelula/libelula.obj', import.meta.url), 'utf8'));
const metadata = JSON.parse(fs.readFileSync(new URL('../public/assets/libelula/libelula-rig.json', import.meta.url)));
applyLibelulaMaterials(ship, metadata);
const counts = () => {
  const materials = {}, parts = []; let groups = 0;
  ship.traverse(mesh => {
    if (!mesh.isMesh) return;
    parts.push(mesh.name);
    for (const group of mesh.geometry.groups) {
      const name = mesh.material[group.materialIndex].name;
      materials[name] = (materials[name] || 0) + group.count;
      groups++;
    }
  });
  return { materials, parts, groups };
};
const before = counts(); compactMaterialGroups(ship); const after = counts();
assert.deepEqual(after.materials, before.materials, 'preserve triangle count for every material');
assert.deepEqual(after.parts, before.parts, 'preserve all rig parts');
assert.ok(after.groups < before.groups * .3, 'reduce ship draw groups by at least 70%');
console.log(`PASS ship optimization: ${before.groups} → ${after.groups} draw groups, materials and rig parts preserved`);

// The roll is simulation state, so rewind and frame-rate changes preserve it.
const { snapshotSim, restoreSim } = await import('../src/game/simulation.js');
function spinSession(fps) {
  const course = createCourse(layout), config = createGameConfig();
  const session = createSession({ course, config }); session.start();
  for (let i = 0; i < fps * 2; i++) session.frame(1 / fps, { x: 0, y: 0, spin: true });
  assert.equal(session.sim.ship.spinTurns, 1, 'holding E must not repeatedly spin');
  assert.equal(session.sim.ship.spinAngle, 360);
  assert.equal(session.sim.ship.invuln, 0, 'a visual roll grants no immunity');
  session.frame(1 / fps, { x: 0, y: 0, spin: false });
  for (let i = 0; i < Math.round(fps * .4); i++) session.frame(1 / fps, { x: 0, y: .4, spin: true });
  const snapshot = snapshotSim(session.sim);
  assert.ok(snapshot.ship.spinAngle > 360 && snapshot.ship.spinAngle < 720);
  const angle = snapshot.ship.spinAngle;
  for (let i = 0; i < fps; i++) session.frame(1 / fps, { x: 0, y: 0, spin: false });
  assert.equal(session.sim.ship.spinTurns, 2);
  restoreSim(session.sim, snapshot);
  assert.equal(session.sim.ship.spinAngle, angle, 'restore the precise angle');
  assert.ok(session.sim.ship.roll < 0, 'bank into a climbing maneuver');
  return angle;
}
const spinAngles = [30, 60, 120].map(spinSession);
assert.ok(Math.max(...spinAngles) - Math.min(...spinAngles) < 1e-6, 'roll is frame-rate independent');
console.log('PASS roll: 360° on press, no repeat/immunity, bank, rewind restore, identical at 30/60/120 fps');

const { cinematicFrame } = await import('../src/rewindCinematic.js');
assert.equal(cinematicFrame('winding', 0).focus, 0);
assert.equal(cinematicFrame('winding', .3).focus, 1);
assert.equal(cinematicFrame('winding', .3).spin, 0, 'zoom arrives before spin');
assert.equal(cinematicFrame('winding', 1).spin, 1);
assert.deepEqual(cinematicFrame('winding', 1), cinematicFrame('rewinding', 0), 'continuous camera, glow and dim at playback transition');
assert.equal(cinematicFrame('rewinding', 1).focus, 0);
assert.equal(cinematicFrame('playing').dim, 0);
assert.ok(cinematicFrame('winding', .5, true).dim < cinematicFrame('winding', .5).dim);
console.log('PASS cinematic: zoom before spin, continuous playback transition, clean return and reduced effects');
